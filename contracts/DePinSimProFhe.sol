pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DePinSimProFhe is ZamaEthereumConfig {
    
    struct CoverageData {
        string locationId;                    
        euint32 encryptedCoordinates;        
        uint256 publicCoverageRadius;          
        uint256 publicSignalStrength;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedCoordinates; 
        bool isVerified; 
    }
    

    mapping(string => CoverageData) public coverageData;
    
    string[] public locationIds;
    
    event CoverageDataCreated(string indexed locationId, address indexed creator);
    event DecryptionVerified(string indexed locationId, uint32 decryptedCoordinates);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createCoverageData(
        string calldata locationId,
        string calldata name,
        externalEuint32 encryptedCoordinates,
        bytes calldata inputProof,
        uint256 publicCoverageRadius,
        uint256 publicSignalStrength,
        string calldata description
    ) external {
        require(bytes(coverageData[locationId].locationId).length == 0, "Coverage data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedCoordinates, inputProof)), "Invalid encrypted input");
        
        coverageData[locationId] = CoverageData({
            locationId: name,
            encryptedCoordinates: FHE.fromExternal(encryptedCoordinates, inputProof),
            publicCoverageRadius: publicCoverageRadius,
            publicSignalStrength: publicSignalStrength,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedCoordinates: 0,
            isVerified: false
        });
        
        FHE.allowThis(coverageData[locationId].encryptedCoordinates);
        
        FHE.makePubliclyDecryptable(coverageData[locationId].encryptedCoordinates);
        
        locationIds.push(locationId);
        
        emit CoverageDataCreated(locationId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata locationId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(coverageData[locationId].locationId).length > 0, "Coverage data does not exist");
        require(!coverageData[locationId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(coverageData[locationId].encryptedCoordinates);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        coverageData[locationId].decryptedCoordinates = decodedValue;
        coverageData[locationId].isVerified = true;
        
        emit DecryptionVerified(locationId, decodedValue);
    }
    
    function getEncryptedCoordinates(string calldata locationId) external view returns (euint32) {
        require(bytes(coverageData[locationId].locationId).length > 0, "Coverage data does not exist");
        return coverageData[locationId].encryptedCoordinates;
    }
    
    function getCoverageData(string calldata locationId) external view returns (
        string memory name,
        uint256 publicCoverageRadius,
        uint256 publicSignalStrength,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedCoordinates
    ) {
        require(bytes(coverageData[locationId].locationId).length > 0, "Coverage data does not exist");
        CoverageData storage data = coverageData[locationId];
        
        return (
            data.locationId,
            data.publicCoverageRadius,
            data.publicSignalStrength,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedCoordinates
        );
    }
    
    function getAllLocationIds() external view returns (string[] memory) {
        return locationIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}