const hre = require('hardhat');
const fs = require('fs');
const path = require('path');

async function main() {
  console.log('==================================================');
  console.log(' Deploying FarmLinkOrderRegistry Smart Contract');
  console.log('==================================================');

  const [deployer, writer] = await hre.ethers.getSigners();
  console.log('Deployer (Owner) Address:', deployer.address);
  // If a second account is available, assign it as authorizedWriter, otherwise deployer
  const authorizedWriterAddress = writer ? writer.address : deployer.address;
  console.log('Authorized Writer Address:', authorizedWriterAddress);

  const FarmLinkOrderRegistry = await hre.ethers.getContractFactory('FarmLinkOrderRegistry');
  const registry = await FarmLinkOrderRegistry.deploy(authorizedWriterAddress);

  await registry.waitForDeployment();
  const contractAddress = await registry.getAddress();

  console.log('\n FarmLinkOrderRegistry deployed successfully!');
  console.log(' Contract Address:', contractAddress);
  console.log(' Network:', hre.network.name);

  // Write deployment info to deployment.json in blockchain/ and backend/
  const deploymentInfo = {
    contractAddress,
    network: hre.network.name,
    chainId: hre.network.config.chainId || 31337,
    owner: deployer.address,
    authorizedWriter: authorizedWriterAddress,
    deployedAt: new Date().toISOString()
  };

  const deploymentPath = path.join(__dirname, '..', 'deployment.json');
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentInfo, null, 2));
  console.log(' Saved deployment info to:', deploymentPath);

  // Also write ABI and address to backend for seamless backend integration
  const backendConfigDir = path.join(__dirname, '..', '..', 'backend', 'config');
  if (fs.existsSync(backendConfigDir)) {
    const backendDeploymentPath = path.join(backendConfigDir, 'blockchainDeployment.json');
    fs.writeFileSync(backendDeploymentPath, JSON.stringify(deploymentInfo, null, 2));
    console.log(' Saved backend config to:', backendDeploymentPath);
  }

  console.log('==================================================\n');
  return contractAddress;
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Deployment failed:', error);
      process.exit(1);
    });
}

module.exports = main;
