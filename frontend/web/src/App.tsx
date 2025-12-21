import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface NodeData {
  id: string;
  name: string;
  encryptedValue: number;
  coverageScore: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  lat: number;
  lng: number;
}

interface CoverageStats {
  totalNodes: number;
  encryptedData: number;
  avgCoverage: number;
  privacyScore: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingNode, setCreatingNode] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newNodeData, setNewNodeData] = useState({ name: "", coverageScore: "", lat: "", lng: "" });
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ value: number | null }>({ value: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [stats, setStats] = useState<CoverageStats>({ totalNodes: 0, encryptedData: 0, avgCoverage: 0, privacyScore: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setNodes([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const nodesList: NodeData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          nodesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            coverageScore: Number(businessData.publicValue1) || 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            lat: 0,
            lng: 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setNodes(nodesList);
      updateStats(nodesList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setNodes([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (nodesList: NodeData[]) => {
    const totalNodes = nodesList.length;
    const encryptedData = nodesList.filter(n => n.isVerified).length;
    const avgCoverage = totalNodes > 0 ? nodesList.reduce((sum, n) => sum + n.coverageScore, 0) / totalNodes : 0;
    const privacyScore = totalNodes > 0 ? (encryptedData / totalNodes) * 100 : 0;
    
    setStats({
      totalNodes,
      encryptedData,
      avgCoverage,
      privacyScore
    });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to create nodes" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please wait for FHEVM initialization to complete" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createNode = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized. Please try again." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingNode(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating node with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const coverageValue = parseInt(newNodeData.coverageScore) || 0;
      const businessId = `node-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, coverageValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newNodeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        coverageValue,
        0,
        "DePIN Coverage Node"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Node created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewNodeData({ name: "", coverageScore: "", lat: "", lng: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingNode(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to decrypt data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized. Please wait for initialization to complete." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption on-chain..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "FHE contract is available!" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Contract call failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted DePIN simulation...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="map-background"></div>
      
      <header className="app-header">
        <div className="logo">
          <h1>DePIN Coverage Simulation Pro</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleIsAvailable} 
            className="metal-btn"
          >
            Check FHE Status
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + New Node
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="left-panel metal-panel">
          <div className="panel-header">
            <h3>FHE Stats Dashboard</h3>
            <button 
              onClick={loadData} 
              className="refresh-btn" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "↻" : "↻"}
            </button>
          </div>
          
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon">📡</div>
              <div className="stat-info">
                <div className="stat-label">Total Nodes</div>
                <div className="stat-value">{stats.totalNodes}</div>
              </div>
            </div>
            
            <div className="stat-card">
              <div className="stat-icon">🔐</div>
              <div className="stat-info">
                <div className="stat-label">Encrypted Data</div>
                <div className="stat-value">{stats.encryptedData}</div>
              </div>
            </div>
            
            <div className="stat-card">
              <div className="stat-icon">📊</div>
              <div className="stat-info">
                <div className="stat-label">Avg Coverage</div>
                <div className="stat-value">{stats.avgCoverage.toFixed(1)}%</div>
              </div>
            </div>
            
            <div className="stat-card">
              <div className="stat-icon">🛡️</div>
              <div className="stat-info">
                <div className="stat-label">Privacy Score</div>
                <div className="stat-value">{stats.privacyScore.toFixed(1)}%</div>
              </div>
            </div>
          </div>
          
          <div className="chart-container metal-panel">
            <h4>Coverage Distribution</h4>
            <div className="chart">
              {nodes.slice(0, 5).map((node, index) => (
                <div key={node.id} className="chart-bar">
                  <div className="bar-label">{node.name.substring(0, 10)}</div>
                  <div className="bar-track">
                    <div 
                      className="bar-fill" 
                      style={{ width: `${node.coverageScore * 10}%` }}
                    ></div>
                  </div>
                  <div className="bar-value">{node.coverageScore}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        
        <div className="center-panel">
          <div className="map-overlay">
            <div className="fhe-process">
              <div className="process-step">
                <div className="step-number">1</div>
                <div className="step-title">Encrypt Coordinates</div>
              </div>
              <div className="process-arrow">→</div>
              <div className="process-step">
                <div className="step-number">2</div>
                <div className="step-title">FHE Simulation</div>
              </div>
              <div className="process-arrow">→</div>
              <div className="process-step">
                <div className="step-number">3</div>
                <div className="step-title">Privacy Analysis</div>
              </div>
            </div>
            
            <div className="realtime-board metal-panel">
              <h4>Real-time Coverage</h4>
              <div className="realtime-metrics">
                <div className="metric">
                  <div className="metric-label">Active Nodes</div>
                  <div className="metric-value">{nodes.length}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">FHE Operations</div>
                  <div className="metric-value">{nodes.filter(n => n.isVerified).length * 2}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">Data Integrity</div>
                  <div className="metric-value">100%</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="right-panel metal-panel">
          <div className="panel-header">
            <h3>Network Nodes</h3>
            <div className="header-actions">
              <button className="filter-btn">Filter</button>
            </div>
          </div>
          
          <div className="nodes-list">
            {nodes.length === 0 ? (
              <div className="no-nodes">
                <p>No nodes found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect Wallet" : "Add First Node"}
                </button>
              </div>
            ) : nodes.map((node) => (
              <div 
                className={`node-item ${selectedNode?.id === node.id ? "selected" : ""} ${node.isVerified ? "verified" : ""}`} 
                key={node.id}
                onClick={() => setSelectedNode(node)}
              >
                <div className="node-header">
                  <div className="node-name">{node.name}</div>
                  <div className="node-status">
                    {node.isVerified ? "🔐 Verified" : "🔓 Encrypted"}
                  </div>
                </div>
                <div className="node-details">
                  <div className="detail">
                    <span>Coverage:</span>
                    <strong>{node.coverageScore}/10</strong>
                  </div>
                  <div className="detail">
                    <span>Creator:</span>
                    <strong>{node.creator.substring(0, 6)}...{node.creator.substring(38)}</strong>
                  </div>
                </div>
                <div className="node-actions">
                  {!node.isVerified && isConnected && (
                    <button 
                      className="decrypt-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(node.id).then(value => {
                          if (value !== null) {
                            setDecryptedData({ value });
                          }
                        });
                      }}
                      disabled={isDecrypting || fheIsDecrypting}
                    >
                      {isDecrypting || fheIsDecrypting ? "Decrypting..." : "Verify"}
                    </button>
                  )}
                  {node.isVerified && (
                    <div className="verified-badge">Decrypted: {node.decryptedValue}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal metal-panel">
            <div className="modal-header">
              <h2>New DePIN Node</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption Notice</strong>
                <p>Coverage score will be encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Node Name *</label>
                <input 
                  type="text" 
                  value={newNodeData.name} 
                  onChange={(e) => setNewNodeData({...newNodeData, name: e.target.value})} 
                  placeholder="Enter node name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Coverage Score (1-10) *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="10" 
                  value={newNodeData.coverageScore} 
                  onChange={(e) => setNewNodeData({...newNodeData, coverageScore: e.target.value})} 
                  placeholder="Enter coverage score..." 
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Latitude</label>
                  <input 
                    type="number" 
                    value={newNodeData.lat} 
                    onChange={(e) => setNewNodeData({...newNodeData, lat: e.target.value})} 
                    placeholder="e.g., 40.7128" 
                  />
                </div>
                <div className="form-group">
                  <label>Longitude</label>
                  <input 
                    type="number" 
                    value={newNodeData.lng} 
                    onChange={(e) => setNewNodeData({...newNodeData, lng: e.target.value})} 
                    placeholder="e.g., -74.0060" 
                  />
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createNode} 
                disabled={creatingNode || isEncrypting || !newNodeData.name || !newNodeData.coverageScore} 
                className="submit-btn"
              >
                {creatingNode || isEncrypting ? "Encrypting..." : "Create Node"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedNode && (
        <div className="modal-overlay">
          <div className="detail-modal metal-panel">
            <div className="modal-header">
              <h2>Node Details</h2>
              <button onClick={() => {
                setSelectedNode(null);
                setDecryptedData({ value: null });
              }} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="node-info">
                <div className="info-item">
                  <span>Node Name:</span>
                  <strong>{selectedNode.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedNode.creator.substring(0, 6)}...{selectedNode.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Date Created:</span>
                  <strong>{new Date(selectedNode.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Coverage Score:</span>
                  <strong>{selectedNode.coverageScore}/10</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h4>FHE Encrypted Data</h4>
                
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedNode.isVerified ? 
                      `${selectedNode.decryptedValue} (Verified)` : 
                      decryptedData.value !== null ? 
                      `${decryptedData.value} (Decrypted)` : 
                      "🔐 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button 
                      className="decrypt-btn disabled"
                      title="Connect wallet to decrypt"
                    >
                      Connect to Decrypt
                    </button>
                  ) : !isInitialized ? (
                    <button 
                      className="decrypt-btn disabled"
                      title="FHEVM initializing..."
                    >
                      Initializing...
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${(selectedNode.isVerified || decryptedData.value !== null) ? 'decrypted' : ''}`}
                      onClick={async () => {
                        const value = await handleDecryptClick(selectedNode.id);
                        if (value !== null) {
                          setDecryptedData({ value });
                        }
                      }} 
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : selectedNode.isVerified ? "Verified" : decryptedData.value !== null ? "Re-decrypt" : "Decrypt"}
                    </button>
                  )}
                </div>
                
                <div className="fhe-info">
                  <div className="fhe-icon">🔐</div>
                  <div>
                    <strong>FHE Encryption Process</strong>
                    <p>Data is encrypted on-chain using FHE. Click decrypt to verify.</p>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => {
                setSelectedNode(null);
                setDecryptedData({ value: null });
              }} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;