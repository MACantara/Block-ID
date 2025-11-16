const express = require('express');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = 3000;

// Enable CORS for frontend access
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(bodyParser.json());

// Serve static HTML frontend
app.use(express.static(path.join(__dirname)));

// Serve index.html at root
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ========================================
// 1. ISSUER KEYPAIR GENERATION
// ========================================
// Generate RSA keypair for the credential issuer at startup
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

console.log('Issuer keypair generated.');

// ========================================
// 2. MULTI-NODE BLOCKCHAIN SETUP
// ========================================
const NUM_NODES = 100;
const nodes = [];

// Initialize 100 blockchain nodes in memory
for (let i = 0; i < NUM_NODES; i++) {
  nodes.push({
    id: i,
    chain: [], // Each node has its own chain of blocks
    quarantined: false, // Whether node is quarantined due to tampering
    active: true, // Whether node is active in the network
  });
}

console.log(`${NUM_NODES} blockchain nodes initialized.`);

// ========================================
// 3. HELPER FUNCTIONS
// ========================================

/**
 * Canonicalize an object to ensure consistent hashing
 * Sorts keys alphabetically and returns JSON string
 */
function canonicalize(obj) {
  if (typeof obj !== 'object' || obj === null) {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalize).join(',') + ']';
  }
  const keys = Object.keys(obj).sort();
  const pairs = keys.map(key => `"${key}":${canonicalize(obj[key])}`);
  return '{' + pairs.join(',') + '}';
}

/**
 * Hash a credential object using SHA-256
 */
function hashCredential(credential) {
  const canonical = canonicalize(credential);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Sign a hash using the issuer's private key
 */
function signHash(hash) {
  const sign = crypto.createSign('SHA256');
  sign.update(hash);
  sign.end();
  return sign.sign(privateKey, 'hex');
}

/**
 * Verify a signature using the issuer's public key
 */
function verifySignature(hash, signature) {
  try {
    const verify = crypto.createVerify('SHA256');
    verify.update(hash);
    verify.end();
    return verify.verify(publicKey, signature, 'hex');
  } catch (err) {
    return false;
  }
}

/**
 * Validate chain integrity for a single node
 * Returns true if the chain is valid (all blocks properly linked)
 */
function validateChain(chain) {
  if (chain.length === 0) return true;
  
  for (let i = 0; i < chain.length; i++) {
    const block = chain[i];
    
    // First block should have GENESIS as previousHash
    if (i === 0) {
      if (block.index !== 0 || block.previousHash !== 'GENESIS') {
        return false;
      }
    } else {
      // Subsequent blocks must link to the previous block's hash
      const prevBlock = chain[i - 1];
      if (block.index !== prevBlock.index + 1 || block.previousHash !== prevBlock.hash) {
        return false;
      }
    }
  }
  
  return true;
}

// ========================================
// 4. API ENDPOINTS
// ========================================

/**
 * POST /issue
 * Issue a new credential, hash it, sign it, and broadcast to all nodes
 */
app.post('/issue', (req, res) => {
  const { name, school_id, course, year_level } = req.body;

  // Validate required fields
  if (!name || !school_id || !course || !year_level) {
    return res.status(400).json({
      error: 'Missing required fields: name, school_id, course, year_level',
    });
  }

  // Build the credential object
  const credential = {
    name,
    school_id,
    course,
    year_level,
    issuer: 'University Registrar',
    issued_at: new Date().toISOString(),
  };

  // Hash and sign the credential
  const credentialHash = hashCredential(credential);
  const signature = signHash(credentialHash);

  // Broadcast: Add the credential hash as a new block to all active, non-quarantined nodes
  const timestamp = new Date().toISOString();
  
  const activeNodes = nodes.filter(node => node.active && !node.quarantined);
  
  activeNodes.forEach((node) => {
    const lastBlock = node.chain.length > 0 ? node.chain[node.chain.length - 1] : null;
    
    const newBlock = {
      index: lastBlock ? lastBlock.index + 1 : 0,
      previousHash: lastBlock ? lastBlock.hash : 'GENESIS',
      hash: credentialHash,
      timestamp: timestamp,
    };
    
    node.chain.push(newBlock);
  });

  console.log(`Credential issued and broadcasted to ${activeNodes.length} active nodes.`);

  res.json({
    message: 'Credential issued',
    credential,
    signature,
  });
});

/**
 * POST /verify
 * Verify a credential by checking hash presence on majority of nodes and signature validity
 */
app.post('/verify', (req, res) => {
  const { credential, signature } = req.body;

  // Validate input
  if (!credential || !signature) {
    return res.status(400).json({
      error: 'Missing required fields: credential, signature',
    });
  }

  // Recompute the credential hash
  const credentialHash = hashCredential(credential);

  // Check which active, non-quarantined nodes contain this hash
  const activeNodes = nodes.filter(node => node.active && !node.quarantined);
  const nodesContainingHash = activeNodes
    .filter(node => node.chain.some(block => block.hash === credentialHash))
    .map(node => node.id);

  // Verify signature
  const signatureValid = verifySignature(credentialHash, signature);

  // Determine validity based on consensus (majority of ACTIVE nodes)
  const activeNodeCount = activeNodes.length;
  const majorityThreshold = Math.ceil(activeNodeCount / 2);
  const foundOnMajority = nodesContainingHash.length >= majorityThreshold;

  let valid = false;
  let reason = '';

  if (nodesContainingHash.length === 0) {
    reason = 'Credential hash not found on any node';
  } else if (!signatureValid) {
    reason = 'Invalid signature';
  } else if (foundOnMajority) {
    valid = true;
    reason = 'Credential is valid. Hash found on majority of nodes.';
  } else {
    reason = `Credential hash found on only ${nodesContainingHash.length} node(s). Majority required.`;
  }

  res.json({
    valid,
    reason,
    nodesWithRecord: nodesContainingHash,
  });
});

/**
 * GET /chain
 * Return all node chains and the issuer's public key
 * Also includes tampering indicators for each block
 */
app.get('/chain', (req, res) => {
  res.json({
    issuerPublicKey: publicKey,
    nodes: nodes.map(node => {
      const chainWithTamperInfo = node.chain.map((block, index) => {
        let isTampered = false;
        
        // Check if this block's previousHash linkage is broken
        if (index === 0) {
          // First block should have GENESIS as previousHash
          if (block.previousHash !== 'GENESIS') {
            isTampered = true;
          }
        } else {
          // Subsequent blocks should link to previous block's hash
          const prevBlock = node.chain[index - 1];
          if (block.previousHash !== prevBlock.hash) {
            isTampered = true;
          }
        }
        
        // Check if the NEXT block's previousHash doesn't match THIS block's hash
        // This detects when THIS block's hash has been tampered with
        if (index < node.chain.length - 1) {
          const nextBlock = node.chain[index + 1];
          if (nextBlock.previousHash !== block.hash) {
            isTampered = true;
          }
        }
        
        return {
          ...block,
          isTampered
        };
      });
      
      return {
        id: node.id,
        chain: chainWithTamperInfo,
        validChain: validateChain(node.chain),
        quarantined: node.quarantined,
        active: node.active,
        length: node.chain.length
      };
    }),
  });
});

/**
 * POST /tamper
 * Simulate tampering with a specific block on a specific node (for testing)
 */
app.post('/tamper', (req, res) => {
  const { nodeId, blockIndex, newHash } = req.body;

  // Validate input
  if (nodeId === undefined || blockIndex === undefined || !newHash) {
    return res.status(400).json({
      error: 'Missing required fields: nodeId, blockIndex, newHash',
    });
  }

  // Find the node
  const node = nodes.find(n => n.id === nodeId);
  if (!node) {
    return res.status(404).json({
      error: `Node ${nodeId} not found`,
    });
  }

  // Find the block
  const block = node.chain.find(b => b.index === blockIndex);
  if (!block) {
    return res.status(404).json({
      error: `Block with index ${blockIndex} not found on node ${nodeId}`,
    });
  }

  // Tamper with the block
  block.hash = newHash;

  console.log(`Block ${blockIndex} on node ${nodeId} tampered.`);

  res.json({
    message: 'Block tampered',
    nodeId,
    blockIndex,
  });
});

/**
 * GET /nodes/status
 * Check the integrity of each node's chain
 */
app.get('/nodes/status', (req, res) => {
  const nodeStatuses = nodes.map(node => ({
    id: node.id,
    validChain: validateChain(node.chain),
    length: node.chain.length,
    quarantined: node.quarantined,
    active: node.active,
  }));

  res.json({
    nodes: nodeStatuses,
  });
});

/**
 * POST /nodes/quarantine
 * Quarantine a node (exclude from consensus and new blocks)
 */
app.post('/nodes/quarantine', (req, res) => {
  const { nodeId } = req.body;

  if (nodeId === undefined) {
    return res.status(400).json({
      error: 'Missing required field: nodeId',
    });
  }

  const node = nodes.find(n => n.id === nodeId);
  if (!node) {
    return res.status(404).json({
      error: `Node ${nodeId} not found`,
    });
  }

  node.quarantined = true;
  console.log(`Node ${nodeId} quarantined.`);

  res.json({
    message: 'Node quarantined',
    nodeId,
    status: 'quarantined',
  });
});

/**
 * POST /nodes/repair
 * Repair a tampered node by copying the valid chain from majority nodes
 */
app.post('/nodes/repair', (req, res) => {
  const { nodeId } = req.body;

  if (nodeId === undefined) {
    return res.status(400).json({
      error: 'Missing required field: nodeId',
    });
  }

  const node = nodes.find(n => n.id === nodeId);
  if (!node) {
    return res.status(404).json({
      error: `Node ${nodeId} not found`,
    });
  }

  // Find a valid node to copy from
  const validNode = nodes.find(n => n.id !== nodeId && validateChain(n.chain) && n.active && !n.quarantined);
  
  if (!validNode) {
    return res.status(400).json({
      error: 'No valid node found to repair from',
    });
  }

  // Deep copy the valid chain
  node.chain = JSON.parse(JSON.stringify(validNode.chain));
  node.quarantined = false;
  node.active = true;

  console.log(`Node ${nodeId} repaired from Node ${validNode.id}.`);

  res.json({
    message: 'Node repaired successfully',
    nodeId,
    repairedFrom: validNode.id,
    newChainLength: node.chain.length,
  });
});

/**
 * POST /nodes/remove
 * Remove a node from the network (mark as inactive)
 */
app.post('/nodes/remove', (req, res) => {
  const { nodeId } = req.body;

  if (nodeId === undefined) {
    return res.status(400).json({
      error: 'Missing required field: nodeId',
    });
  }

  const node = nodes.find(n => n.id === nodeId);
  if (!node) {
    return res.status(404).json({
      error: `Node ${nodeId} not found`,
    });
  }

  node.active = false;
  console.log(`Node ${nodeId} removed from network.`);

  res.json({
    message: 'Node removed from network',
    nodeId,
    status: 'inactive',
  });
});

/**
 * POST /nodes/restore
 * Restore a removed node back to the network
 */
app.post('/nodes/restore', (req, res) => {
  const { nodeId } = req.body;

  if (nodeId === undefined) {
    return res.status(400).json({
      error: 'Missing required field: nodeId',
    });
  }

  const node = nodes.find(n => n.id === nodeId);
  if (!node) {
    return res.status(404).json({
      error: `Node ${nodeId} not found`,
    });
  }

  node.active = true;
  node.quarantined = false;
  console.log(`Node ${nodeId} restored to network.`);

  res.json({
    message: 'Node restored to network',
    nodeId,
    status: 'active',
  });
});

// ========================================
// 5. START SERVER
// ========================================
app.listen(PORT, () => {
  console.log(`✓ Blockchain Identity Verification System running on http://localhost:${PORT}`);
  console.log(`✓ ${NUM_NODES} nodes initialized`);
  console.log('\nAvailable endpoints:');
  console.log('  POST   /issue             - Issue a new credential');
  console.log('  POST   /verify            - Verify a credential');
  console.log('  GET    /chain             - View all node chains');
  console.log('  POST   /tamper            - Tamper with a block (testing)');
  console.log('  GET    /nodes/status      - Check chain integrity');
  console.log('  POST   /nodes/quarantine  - Quarantine a tampered node');
  console.log('  POST   /nodes/repair      - Repair a node from valid chain');
  console.log('  POST   /nodes/remove      - Remove a node from network');
  console.log('  POST   /nodes/restore     - Restore a removed node');
});
