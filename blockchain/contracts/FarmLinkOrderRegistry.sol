// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title FarmLinkOrderRegistry
 * @dev Tamper-evident on-chain cryptographic registry for FARMlink AI agricultural order events.
 *
 * Stores immutable event commitments (Keccak-256 hashes) and maintains a sequential,
 * cryptographically linked event hash chain for each order.
 *
 * Immutability Guarantee:
 * - Event entries can NEVER be modified, overwritten, or deleted.
 * - Previous event hashes are strictly enforced against on-chain state to prevent reordering.
 */
contract FarmLinkOrderRegistry {
    // ==========================================
    // STRUCTS
    // ==========================================

    struct OrderEvent {
        uint256 sequence;
        string eventType;
        bytes32 eventHash;
        bytes32 previousEventHash;
        uint256 timestamp;
    }

    // ==========================================
    // STATE VARIABLES
    // ==========================================

    address public owner;
    address public authorizedWriter;

    // Mapping from orderId => array of sequential OrderEvents
    mapping(string => OrderEvent[]) private _orderEvents;

    // Mapping from orderId => latest event hash
    mapping(string => bytes32) private _latestEventHash;

    // Mapping from orderId => latest sequence number recorded
    mapping(string => uint256) private _latestSequence;

    // Total unique orders tracked in registry
    uint256 public totalOrdersTracked;

    // Total events recorded across all orders
    uint256 public totalEventsRecorded;

    // Mapping to track if an orderId has been initiated
    mapping(string => bool) private _orderExists;

    // ==========================================
    // EVENTS
    // ==========================================

    event OrderEventRecorded(
        string indexed orderIdIndexed,
        string orderId,
        uint256 indexed sequence,
        string eventType,
        bytes32 indexed eventHash,
        bytes32 previousEventHash,
        uint256 timestamp,
        address recordedBy
    );

    event AuthorizedWriterUpdated(
        address indexed previousWriter,
        address indexed newWriter
    );

    event OwnershipTransferred(
        address indexed previousOwner,
        address indexed newOwner
    );

    // ==========================================
    // CUSTOM ERRORS
    // ==========================================

    error OnlyOwner(address caller);
    error UnauthorizedWriter(address caller);
    error InvalidAddress();
    error EmptyOrderId();
    error EmptyEventType();
    error InvalidEventHash();
    error InvalidSequence(uint256 expected, uint256 provided);
    error InvalidPreviousHash(bytes32 expected, bytes32 provided);
    error OrderNotFound();
    error EventNotFound();

    // ==========================================
    // MODIFIERS
    // ==========================================

    modifier onlyOwner() {
        if (msg.sender != owner) {
            revert OnlyOwner(msg.sender);
        }
        _;
    }

    modifier onlyAuthorizedWriter() {
        if (msg.sender != authorizedWriter && msg.sender != owner) {
            revert UnauthorizedWriter(msg.sender);
        }
        _;
    }

    // ==========================================
    // CONSTRUCTOR
    // ==========================================

    /**
     * @param initialWriter Address of the backend wallet authorized to commit order events.
     */
    constructor(address initialWriter) {
        if (initialWriter == address(0)) {
            revert InvalidAddress();
        }
        owner = msg.sender;
        authorizedWriter = initialWriter;

        emit OwnershipTransferred(address(0), msg.sender);
        emit AuthorizedWriterUpdated(address(0), initialWriter);
    }

    // ==========================================
    // WRITE FUNCTIONS
    // ==========================================

    /**
     * @notice Records an immutable cryptographic order event commitment on-chain.
     * @param orderId Unique identifier of the order (e.g. MongoDB order ID).
     * @param sequence Sequential 1-based index of this event in the order's history.
     * @param eventType Standard event type (e.g. ORDER_CREATED, PRICE_AGREED, ORDER_CONFIRMED).
     * @param eventHash Keccak-256 hash of the canonicalized event payload.
     * @param previousEventHash Keccak-256 hash of the preceding event (bytes32(0) for sequence 1).
     */
    function recordOrderEvent(
        string calldata orderId,
        uint256 sequence,
        string calldata eventType,
        bytes32 eventHash,
        bytes32 previousEventHash
    ) external onlyAuthorizedWriter {
        if (bytes(orderId).length == 0) revert EmptyOrderId();
        if (bytes(eventType).length == 0) revert EmptyEventType();
        if (eventHash == bytes32(0)) revert InvalidEventHash();

        uint256 currentSeq = _latestSequence[orderId];
        uint256 expectedSeq = currentSeq + 1;

        if (sequence != expectedSeq) {
            revert InvalidSequence(expectedSeq, sequence);
        }

        bytes32 currentLatestHash = _latestEventHash[orderId];

        // For first event (seq 1), previousEventHash must be bytes32(0)
        // For subsequent events, previousEventHash MUST match the latest recorded hash
        if (sequence == 1) {
            if (previousEventHash != bytes32(0)) {
                revert InvalidPreviousHash(bytes32(0), previousEventHash);
            }
            if (!_orderExists[orderId]) {
                _orderExists[orderId] = true;
                totalOrdersTracked++;
            }
        } else {
            if (previousEventHash != currentLatestHash) {
                revert InvalidPreviousHash(currentLatestHash, previousEventHash);
            }
        }

        // Create immutable event record
        OrderEvent memory newEvent = OrderEvent({
            sequence: sequence,
            eventType: eventType,
            eventHash: eventHash,
            previousEventHash: previousEventHash,
            timestamp: block.timestamp
        });

        _orderEvents[orderId].push(newEvent);
        _latestEventHash[orderId] = eventHash;
        _latestSequence[orderId] = sequence;
        totalEventsRecorded++;

        emit OrderEventRecorded(
            orderId,
            orderId,
            sequence,
            eventType,
            eventHash,
            previousEventHash,
            block.timestamp,
            msg.sender
        );
    }

    /**
     * @notice Updates the backend address authorized to commit events.
     * @param newWriter Address of the new authorized backend writer.
     */
    function setAuthorizedWriter(address newWriter) external onlyOwner {
        if (newWriter == address(0)) revert InvalidAddress();
        address oldWriter = authorizedWriter;
        authorizedWriter = newWriter;
        emit AuthorizedWriterUpdated(oldWriter, newWriter);
    }

    /**
     * @notice Transfers ownership of the registry contract.
     * @param newOwner Address of the new contract owner.
     */
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidAddress();
        address oldOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(oldOwner, newOwner);
    }

    // ==========================================
    // READ & VERIFICATION FUNCTIONS
    // ==========================================

    /**
     * @notice Returns the number of events recorded for an order.
     */
    function getEventCount(string calldata orderId) external view returns (uint256) {
        return _orderEvents[orderId].length;
    }

    /**
     * @notice Returns the latest event for an order.
     */
    function getLatestEvent(string calldata orderId)
        external
        view
        returns (OrderEvent memory)
    {
        uint256 count = _orderEvents[orderId].length;
        if (count == 0) revert OrderNotFound();
        return _orderEvents[orderId][count - 1];
    }

    /**
     * @notice Returns an event for an order by sequence number (1-based).
     */
    function getOrderEventBySequence(string calldata orderId, uint256 sequence)
        external
        view
        returns (OrderEvent memory)
    {
        uint256 count = _orderEvents[orderId].length;
        if (sequence == 0 || sequence > count) revert EventNotFound();
        return _orderEvents[orderId][sequence - 1];
    }

    /**
     * @notice Returns all events for an order in chronological order.
     */
    function getAllEvents(string calldata orderId)
        external
        view
        returns (OrderEvent[] memory)
    {
        return _orderEvents[orderId];
    }

    /**
     * @notice Verifies if a given hash matches the on-chain recorded hash for an order at a sequence.
     */
    function verifyEventHash(
        string calldata orderId,
        uint256 sequence,
        bytes32 expectedHash
    ) external view returns (bool) {
        uint256 count = _orderEvents[orderId].length;
        if (sequence == 0 || sequence > count) return false;
        return _orderEvents[orderId][sequence - 1].eventHash == expectedHash;
    }
}
