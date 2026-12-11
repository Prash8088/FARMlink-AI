require('@nomicfoundation/hardhat-toolbox');

const sepoliaRpcUrl = (process.env.SEPOLIA_RPC_URL || '').trim();
const polygonAmoyRpcUrl = (process.env.POLYGON_AMOY_RPC_URL || '').trim();
const deployerPrivateKey = (process.env.DEPLOYER_PRIVATE_KEY || '').trim();
const liveAccounts = deployerPrivateKey ? [deployerPrivateKey] : [];

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200
      }
    }
  },
  networks: {
    hardhat: {
      chainId: 31337
    },
    localhost: {
      url: 'http://127.0.0.1:8545',
      chainId: 31337
    },
    ...(sepoliaRpcUrl && {
      sepolia: {
        url: sepoliaRpcUrl,
        chainId: 11155111,
        accounts: liveAccounts
      }
    }),
    ...(polygonAmoyRpcUrl && {
      polygonAmoy: {
        url: polygonAmoyRpcUrl,
        chainId: 80002,
        accounts: liveAccounts
      }
    })
  }
};
