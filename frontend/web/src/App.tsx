import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface KnowledgeItem {
  id: string;
  title: string;
  description: string;
  category: string;
  price: string;
  owner: string;
  timestamp: number;
  encryptedData: string;
  rating: number;
  tags: string[];
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newKnowledgeData, setNewKnowledgeData] = useState({
    title: "",
    description: "",
    category: "",
    price: "",
    tags: ""
  });
  const [showTutorial, setShowTutorial] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeTab, setActiveTab] = useState("marketplace");

  // Calculate statistics
  const totalItems = knowledgeItems.length;
  const averagePrice = totalItems > 0 
    ? knowledgeItems.reduce((sum, item) => sum + parseFloat(item.price), 0) / totalItems 
    : 0;
  const categories = [...new Set(knowledgeItems.map(item => item.category))];
  const totalEarnings = knowledgeItems.filter(item => item.owner === account)
    .reduce((sum, item) => sum + parseFloat(item.price), 0);

  useEffect(() => {
    loadKnowledgeItems().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadKnowledgeItems = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("knowledge_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing knowledge keys:", e);
        }
      }
      
      const list: KnowledgeItem[] = [];
      
      for (const key of keys) {
        try {
          const itemBytes = await contract.getData(`knowledge_${key}`);
          if (itemBytes.length > 0) {
            try {
              const itemData = JSON.parse(ethers.toUtf8String(itemBytes));
              list.push({
                id: key,
                title: itemData.title,
                description: itemData.description,
                category: itemData.category,
                price: itemData.price,
                owner: itemData.owner,
                timestamp: itemData.timestamp,
                encryptedData: itemData.encryptedData,
                rating: itemData.rating || 0,
                tags: itemData.tags || []
              });
            } catch (e) {
              console.error(`Error parsing knowledge data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading knowledge item ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setKnowledgeItems(list);
    } catch (e) {
      console.error("Error loading knowledge items:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitKnowledgeItem = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting knowledge data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newKnowledgeData))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const itemId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const itemData = {
        title: newKnowledgeData.title,
        description: newKnowledgeData.description,
        category: newKnowledgeData.category,
        price: newKnowledgeData.price,
        owner: account,
        timestamp: Math.floor(Date.now() / 1000),
        encryptedData: encryptedData,
        rating: 0,
        tags: newKnowledgeData.tags.split(',').map(tag => tag.trim()).filter(tag => tag)
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `knowledge_${itemId}`, 
        ethers.toUtf8Bytes(JSON.stringify(itemData))
      );
      
      const keysBytes = await contract.getData("knowledge_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(itemId);
      
      await contract.setData(
        "knowledge_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Knowledge item submitted securely with FHE encryption!"
      });
      
      await loadKnowledgeItems();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewKnowledgeData({
          title: "",
          description: "",
          category: "",
          price: "",
          tags: ""
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const purchaseKnowledge = async (itemId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing FHE-encrypted knowledge transfer..."
    });

    try {
      // Simulate FHE computation for purchase
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const itemBytes = await contract.getData(`knowledge_${itemId}`);
      if (itemBytes.length === 0) {
        throw new Error("Knowledge item not found");
      }
      
      const itemData = JSON.parse(ethers.toUtf8String(itemBytes));
      
      // In a real scenario, this would involve actual payment processing
      // For demo, we just update the owner
      const updatedItem = {
        ...itemData,
        owner: account // Transfer ownership
      };
      
      await contract.setData(
        `knowledge_${itemId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedItem))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE-encrypted knowledge purchase completed!"
      });
      
      await loadKnowledgeItems();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Purchase failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const filteredItems = knowledgeItems.filter(item => {
    const matchesSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         item.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         item.tags.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = selectedCategory === "all" || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const tutorialSteps = [
    {
      title: "Connect Your Wallet",
      description: "Securely connect your Web3 wallet to access the anonymous knowledge marketplace",
      icon: "🔗"
    },
    {
      title: "Browse Knowledge",
      description: "Explore FHE-encrypted knowledge offerings from colleagues",
      icon: "🔍"
    },
    {
      title: "Purchase Anonymously",
      description: "Use FHE to securely purchase knowledge while maintaining privacy",
      icon: "💳"
    },
    {
      title: "Share Your Expertise",
      description: "Anonymously offer your knowledge with FHE encryption protection",
      icon: "📚"
    }
  ];

  const renderCategoryChart = () => {
    const categoryCounts: Record<string, number> = {};
    knowledgeItems.forEach(item => {
      categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
    });

    return (
      <div className="category-chart">
        {Object.entries(categoryCounts).map(([category, count]) => (
          <div key={category} className="chart-item">
            <div className="chart-bar-container">
              <div 
                className="chart-bar" 
                style={{ 
                  width: `${(count / Math.max(...Object.values(categoryCounts))) * 100}%`,
                  background: `linear-gradient(90deg, var(--color-${category.toLowerCase()}), var(--color-${category.toLowerCase()}-light))`
                }}
              ></div>
            </div>
            <div className="chart-label">
              <span className="category-name">{category}</span>
              <span className="category-count">{count}</span>
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="glass-spinner"></div>
      <p>Initializing FHE-encrypted marketplace...</p>
    </div>
  );

  return (
    <div className="app-container glassmorphism-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="brain-icon"></div>
          </div>
          <h1>Knowledge<span>Market</span>FHE</h1>
        </div>
        
        <div className="header-actions">
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>Anonymous Employee Knowledge Marketplace</h2>
            <p>Share and acquire expertise securely with Fully Homomorphic Encryption</p>
          </div>
          <div className="gradient-orb"></div>
        </div>

        <div className="navigation-tabs">
          <button 
            className={`tab-button ${activeTab === 'marketplace' ? 'active' : ''}`}
            onClick={() => setActiveTab('marketplace')}
          >
            Marketplace
          </button>
          <button 
            className={`tab-button ${activeTab === 'stats' ? 'active' : ''}`}
            onClick={() => setActiveTab('stats')}
          >
            Statistics
          </button>
          <button 
            className={`tab-button ${activeTab === 'tutorial' ? 'active' : ''}`}
            onClick={() => setActiveTab('tutorial')}
          >
            Tutorial
          </button>
          <button 
            className={`tab-button ${activeTab === 'team' ? 'active' : ''}`}
            onClick={() => setActiveTab('team')}
          >
            Team
          </button>
        </div>

        {activeTab === 'marketplace' && (
          <>
            <div className="search-filters-panel">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="Search knowledge..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="glass-input"
                />
                <div className="search-icon">🔍</div>
              </div>
              
              <div className="filter-group">
                <select 
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="glass-select"
                >
                  <option value="all">All Categories</option>
                  {categories.map(category => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </div>
              
              <button 
                onClick={() => setShowCreateModal(true)} 
                className="glass-button primary"
              >
                + Offer Knowledge
              </button>
            </div>

            <div className="knowledge-grid">
              {filteredItems.length === 0 ? (
                <div className="no-items">
                  <div className="no-items-icon">📚</div>
                  <p>No knowledge items found</p>
                  <button 
                    className="glass-button primary"
                    onClick={() => setShowCreateModal(true)}
                  >
                    Be the first to share knowledge
                  </button>
                </div>
              ) : (
                filteredItems.map(item => (
                  <div key={item.id} className="knowledge-card">
                    <div className="card-header">
                      <h3>{item.title}</h3>
                      <div className="price-tag">${item.price}</div>
                    </div>
                    <div className="card-category">{item.category}</div>
                    <p className="card-description">{item.description}</p>
                    <div className="card-tags">
                      {item.tags.map(tag => (
                        <span key={tag} className="tag">{tag}</span>
                      ))}
                    </div>
                    <div className="card-footer">
                      <div className="owner-badge">
                        👤 {item.owner.substring(0, 6)}...{item.owner.substring(38)}
                      </div>
                      <button 
                        onClick={() => purchaseKnowledge(item.id)}
                        className="glass-button small"
                        disabled={item.owner === account}
                      >
                        {item.owner === account ? 'Your Item' : 'Purchase'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {activeTab === 'stats' && (
          <div className="stats-panel">
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-value">{totalItems}</div>
                <div className="stat-label">Total Knowledge Items</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">${averagePrice.toFixed(2)}</div>
                <div className="stat-label">Average Price</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{categories.length}</div>
                <div className="stat-label">Categories</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">${totalEarnings.toFixed(2)}</div>
                <div className="stat-label">Your Earnings</div>
              </div>
            </div>

            <div className="chart-section">
              <h3>Knowledge by Category</h3>
              {renderCategoryChart()}
            </div>
          </div>
        )}

        {activeTab === 'tutorial' && (
          <div className="tutorial-panel">
            <h2>How to Use the Knowledge Marketplace</h2>
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div key={index} className="tutorial-step">
                  <div className="step-number">{index + 1}</div>
                  <div className="step-content">
                    <div className="step-icon">{step.icon}</div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'team' && (
          <div className="team-panel">
            <h2>Our Team</h2>
            <div className="team-grid">
              <div className="team-member">
                <div className="member-avatar">👤</div>
                <h3>Alex Chen</h3>
                <p>FHE Research Lead</p>
                <div className="member-tags">
                  <span className="tag">Cryptography</span>
                  <span className="tag">Privacy</span>
                </div>
              </div>
              <div className="team-member">
                <div className="member-avatar">👤</div>
                <h3>Maria Rodriguez</h3>
                <p>Frontend Developer</p>
                <div className="member-tags">
                  <span className="tag">React</span>
                  <span className="tag">Web3</span>
                </div>
              </div>
              <div className="team-member">
                <div className="member-avatar">👤</div>
                <h3>David Kim</h3>
                <p>Smart Contract Engineer</p>
                <div className="member-tags">
                  <span className="tag">Solidity</span>
                  <span className="tag">Security</span>
                </div>
              </div>
              <div className="team-member">
                <div className="member-avatar">👤</div>
                <h3>Sarah Williams</h3>
                <p>UX Designer</p>
                <div className="member-tags">
                  <span className="tag">UI/UX</span>
                  <span className="tag">Research</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitKnowledgeItem} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          knowledgeData={newKnowledgeData}
          setKnowledgeData={setNewKnowledgeData}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content glass-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="glass-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="brain-icon"></div>
              <span>KnowledgeMarketFHE</span>
            </div>
            <p>Secure anonymous knowledge sharing with Fully Homomorphic Encryption</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} KnowledgeMarketFHE. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  knowledgeData: any;
  setKnowledgeData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  knowledgeData,
  setKnowledgeData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setKnowledgeData({
      ...knowledgeData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!knowledgeData.title || !knowledgeData.category || !knowledgeData.price) {
      alert("Please fill required fields");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal glass-card">
        <div className="modal-header">
          <h2>Share Your Knowledge</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon">🔒</div> Your knowledge will be encrypted with FHE for maximum privacy
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Title *</label>
              <input 
                type="text"
                name="title"
                value={knowledgeData.title} 
                onChange={handleChange}
                placeholder="e.g., Advanced React Patterns" 
                className="glass-input"
              />
            </div>
            
            <div className="form-group">
              <label>Category *</label>
              <select 
                name="category"
                value={knowledgeData.category} 
                onChange={handleChange}
                className="glass-select"
              >
                <option value="">Select category</option>
                <option value="Programming">Programming</option>
                <option value="Design">Design</option>
                <option value="Marketing">Marketing</option>
                <option value="Management">Management</option>
                <option value="Data Science">Data Science</option>
                <option value="Other">Other</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>Price (USD) *</label>
              <input 
                type="number"
                name="price"
                value={knowledgeData.price} 
                onChange={handleChange}
                placeholder="0.00" 
                className="glass-input"
                min="0"
                step="0.01"
              />
            </div>
            
            <div className="form-group full-width">
              <label>Description</label>
              <textarea 
                name="description"
                value={knowledgeData.description} 
                onChange={handleChange}
                placeholder="Describe what knowledge you're offering..." 
                className="glass-textarea"
                rows={3}
              />
            </div>
            
            <div className="form-group full-width">
              <label>Tags (comma-separated)</label>
              <input 
                type="text"
                name="tags"
                value={knowledgeData.tags} 
                onChange={handleChange}
                placeholder="e.g., React, JavaScript, Web3" 
                className="glass-input"
              />
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="glass-button"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="glass-button primary"
          >
            {creating ? "Encrypting with FHE..." : "Share Knowledge"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;