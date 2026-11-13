const { expect } = require('chai');
const { ethers } = require('hardhat');

describe('FarmLinkOrderRegistry Smart Contract', function () {
  let registry;
  let owner;
  let writer;
  let unauthorized;
  let newWriter;

  const orderId = 'ORD-2026-98124';
  const dummyHash1 = ethers.keccak256(ethers.toUtf8Bytes('ORDER_CREATED_PAYLOAD'));
  const dummyHash2 = ethers.keccak256(ethers.toUtf8Bytes('BUYER_OFFER_PAYLOAD'));
  const dummyHash3 = ethers.keccak256(ethers.toUtf8Bytes('PRICE_AGREED_PAYLOAD'));
  const zeroHash = ethers.ZeroHash;

  beforeEach(async function () {
    [owner, writer, unauthorized, newWriter] = await ethers.getSigners();

    const FarmLinkOrderRegistry = await ethers.getContractFactory('FarmLinkOrderRegistry');
    registry = await FarmLinkOrderRegistry.deploy(writer.address);
    await registry.waitForDeployment();
  });

  describe('1. Deployment & Roles', function () {
    it('should set the deployer as owner', async function () {
      expect(await registry.owner()).to.equal(owner.address);
    });

    it('should set the authorized writer correctly', async function () {
      expect(await registry.authorizedWriter()).to.equal(writer.address);
    });

    it('should reject deployment with zero address writer', async function () {
      const FarmLinkOrderRegistry = await ethers.getContractFactory('FarmLinkOrderRegistry');
      await expect(FarmLinkOrderRegistry.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        registry,
        'InvalidAddress'
      );
    });
  });

  describe('2. Access Control', function () {
    it('should allow authorized writer to record events', async function () {
      await expect(
        registry.connect(writer).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash)
      ).to.emit(registry, 'OrderEventRecorded');
    });

    it('should allow owner to record events as well', async function () {
      await expect(
        registry.connect(owner).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash)
      ).to.emit(registry, 'OrderEventRecorded');
    });

    it('should REJECT unauthorized accounts from recording events', async function () {
      await expect(
        registry.connect(unauthorized).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash)
      ).to.be.revertedWithCustomError(registry, 'UnauthorizedWriter');
    });

    it('should allow owner to update authorized writer', async function () {
      await expect(registry.connect(owner).setAuthorizedWriter(newWriter.address))
        .to.emit(registry, 'AuthorizedWriterUpdated')
        .withArgs(writer.address, newWriter.address);

      expect(await registry.authorizedWriter()).to.equal(newWriter.address);

      // New writer can now record
      await expect(
        registry.connect(newWriter).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash)
      ).to.not.be.reverted;
    });

    it('should reject non-owner from updating authorized writer', async function () {
      await expect(
        registry.connect(unauthorized).setAuthorizedWriter(newWriter.address)
      ).to.be.revertedWithCustomError(registry, 'OnlyOwner');
    });

    it('should allow owner to transfer ownership', async function () {
      await expect(registry.connect(owner).transferOwnership(newWriter.address))
        .to.emit(registry, 'OwnershipTransferred')
        .withArgs(owner.address, newWriter.address);

      expect(await registry.owner()).to.equal(newWriter.address);
    });
  });

  describe('3. Sequential Event Recording & Hash Chain Integrity', function () {
    it('should successfully record the first event (sequence 1) with previousEventHash = 0', async function () {
      const tx = await registry.connect(writer).recordOrderEvent(
        orderId,
        1,
        'ORDER_CREATED',
        dummyHash1,
        zeroHash
      );

      const receipt = await tx.wait();
      expect(receipt.status).to.equal(1);

      expect(await registry.getEventCount(orderId)).to.equal(1);

      const latest = await registry.getLatestEvent(orderId);
      expect(latest.sequence).to.equal(1);
      expect(latest.eventType).to.equal('ORDER_CREATED');
      expect(latest.eventHash).to.equal(dummyHash1);
      expect(latest.previousEventHash).to.equal(zeroHash);
    });

    it('should reject sequence 1 if previousEventHash is not zero', async function () {
      await expect(
        registry.connect(writer).recordOrderEvent(
          orderId,
          1,
          'ORDER_CREATED',
          dummyHash1,
          dummyHash2 // invalid for sequence 1!
        )
      ).to.be.revertedWithCustomError(registry, 'InvalidPreviousHash');
    });

    it('should enforce sequential order (cannot skip sequence number)', async function () {
      // Trying to record sequence 2 before sequence 1
      await expect(
        registry.connect(writer).recordOrderEvent(
          orderId,
          2,
          'BUYER_OFFER_SUBMITTED',
          dummyHash2,
          dummyHash1
        )
      ).to.be.revertedWithCustomError(registry, 'InvalidSequence');
    });

    it('should enforce previousEventHash matching the previous event hash', async function () {
      // Record event 1
      await registry.connect(writer).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash);

      // Attempt event 2 with wrong previous hash
      const badPrevHash = ethers.keccak256(ethers.toUtf8Bytes('TAMPERED_PREV_HASH'));
      await expect(
        registry.connect(writer).recordOrderEvent(
          orderId,
          2,
          'BUYER_OFFER_SUBMITTED',
          dummyHash2,
          badPrevHash
        )
      ).to.be.revertedWithCustomError(registry, 'InvalidPreviousHash');
    });

    it('should successfully record a chain of 3 linked events', async function () {
      // Event 1
      await registry.connect(writer).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash);

      // Event 2 (linked to dummyHash1)
      await registry.connect(writer).recordOrderEvent(
        orderId,
        2,
        'BUYER_OFFER_SUBMITTED',
        dummyHash2,
        dummyHash1
      );

      // Event 3 (linked to dummyHash2)
      await registry.connect(writer).recordOrderEvent(
        orderId,
        3,
        'PRICE_AGREED',
        dummyHash3,
        dummyHash2
      );

      expect(await registry.getEventCount(orderId)).to.equal(3);

      const latest = await registry.getLatestEvent(orderId);
      expect(latest.sequence).to.equal(3);
      expect(latest.eventType).to.equal('PRICE_AGREED');
      expect(latest.eventHash).to.equal(dummyHash3);
      expect(latest.previousEventHash).to.equal(dummyHash2);
    });

    it('should reject empty orderId or empty eventType or zero eventHash', async function () {
      await expect(
        registry.connect(writer).recordOrderEvent('', 1, 'ORDER_CREATED', dummyHash1, zeroHash)
      ).to.be.revertedWithCustomError(registry, 'EmptyOrderId');

      await expect(
        registry.connect(writer).recordOrderEvent(orderId, 1, '', dummyHash1, zeroHash)
      ).to.be.revertedWithCustomError(registry, 'EmptyEventType');

      await expect(
        registry.connect(writer).recordOrderEvent(orderId, 1, 'ORDER_CREATED', zeroHash, zeroHash)
      ).to.be.revertedWithCustomError(registry, 'InvalidEventHash');
    });
  });

  describe('4. Read & Verification Functions', function () {
    beforeEach(async function () {
      await registry.connect(writer).recordOrderEvent(orderId, 1, 'ORDER_CREATED', dummyHash1, zeroHash);
      await registry.connect(writer).recordOrderEvent(orderId, 2, 'BUYER_OFFER_SUBMITTED', dummyHash2, dummyHash1);
    });

    it('should verify event hash correctly', async function () {
      expect(await registry.verifyEventHash(orderId, 1, dummyHash1)).to.be.true;
      expect(await registry.verifyEventHash(orderId, 2, dummyHash2)).to.be.true;
      expect(await registry.verifyEventHash(orderId, 1, dummyHash2)).to.be.false; // wrong hash
      expect(await registry.verifyEventHash(orderId, 99, dummyHash1)).to.be.false; // nonexistent seq
    });

    it('should fetch order event by sequence', async function () {
      const ev1 = await registry.getOrderEventBySequence(orderId, 1);
      expect(ev1.sequence).to.equal(1);
      expect(ev1.eventType).to.equal('ORDER_CREATED');
      expect(ev1.eventHash).to.equal(dummyHash1);

      const ev2 = await registry.getOrderEventBySequence(orderId, 2);
      expect(ev2.sequence).to.equal(2);
      expect(ev2.eventType).to.equal('BUYER_OFFER_SUBMITTED');
      expect(ev2.previousEventHash).to.equal(dummyHash1);
    });

    it('should retrieve all events for an order', async function () {
      const all = await registry.getAllEvents(orderId);
      expect(all.length).to.equal(2);
      expect(all[0].eventHash).to.equal(dummyHash1);
      expect(all[1].eventHash).to.equal(dummyHash2);
    });

    it('should guarantee immutability (historical events cannot be altered)', async function () {
      const ev1Before = await registry.getOrderEventBySequence(orderId, 1);

      // Add a third event
      await registry.connect(writer).recordOrderEvent(orderId, 3, 'PRICE_AGREED', dummyHash3, dummyHash2);

      const ev1After = await registry.getOrderEventBySequence(orderId, 1);
      expect(ev1Before.eventHash).to.equal(ev1After.eventHash);
      expect(ev1Before.timestamp).to.equal(ev1After.timestamp);
    });
  });
});
