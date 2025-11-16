# Blockchain Identity Verification System

A multi-node blockchain-inspired digital identity verification system built with Node.js and Express. This system simulates 5 blockchain nodes to demonstrate data immutability, consensus verification, and tampering detection.

## Features

- **Multi-Node Architecture**: Simulates 5 independent blockchain nodes in a single process
- **Credential Issuance**: Issue digital credentials with cryptographic signatures
- **Consensus Verification**: Verify credentials using majority consensus (3 of 5 nodes)
- **Tampering Detection**: Detect and report chain integrity violations
- **Immutable Ledger**: Each block is cryptographically linked to the previous block

## Installation

```bash
npm install express body-parser
```

## Running the Application

```bash
node index.js
```

The server will start on `http://localhost:3000`

## API Endpoints

### 1. Issue a Credential

**POST** `/issue`

Issue a new credential, hash it, sign it, and broadcast to all 5 nodes.

**Request Body:**
```json
{
  "name": "John Doe",
  "school_id": "2021-12345",
  "course": "Computer Science",
  "year_level": "4"
}
```

**Response:**
```json
{
  "message": "Credential issued",
  "credential": {
    "name": "John Doe",
    "school_id": "2021-12345",
    "course": "Computer Science",
    "year_level": "4",
    "issuer": "University Registrar",
    "issued_at": "2025-11-16T10:30:00.000Z"
  },
  "signature": "a1b2c3d4..."
}
```

### 2. Verify a Credential

**POST** `/verify`

Verify a credential by checking its presence on a majority of nodes and validating the signature.

**Request Body:**
```json
{
  "credential": {
    "name": "John Doe",
    "school_id": "2021-12345",
    "course": "Computer Science",
    "year_level": "4",
    "issuer": "University Registrar",
    "issued_at": "2025-11-16T10:30:00.000Z"
  },
  "signature": "a1b2c3d4..."
}
```

**Response:**
```json
{
  "valid": true,
  "reason": "Credential is valid. Hash found on majority of nodes.",
  "nodesWithRecord": [0, 1, 2, 3, 4]
}
```

### 3. View All Chains

**GET** `/chain`

Retrieve all node chains and the issuer's public key.

**Response:**
```json
{
  "issuerPublicKey": "-----BEGIN PUBLIC KEY-----\n...",
  "nodes": [
    {
      "id": 0,
      "chain": [
        {
          "index": 0,
          "previousHash": "GENESIS",
          "hash": "abc123...",
          "timestamp": "2025-11-16T10:30:00.000Z"
        }
      ]
    },
    ...
  ]
}
```

### 4. Tamper with a Block (Testing)

**POST** `/tamper`

Simulate tampering with a specific block on a specific node for testing purposes.

**Request Body:**
```json
{
  "nodeId": 1,
  "blockIndex": 0,
  "newHash": "FAKE_HASH"
}
```

**Response:**
```json
{
  "message": "Block tampered",
  "nodeId": 1,
  "blockIndex": 0
}
```

### 5. Check Node Status

**GET** `/nodes/status`

Check the integrity of each node's chain.

**Response:**
```json
{
  "nodes": [
    { "id": 0, "validChain": true, "length": 3 },
    { "id": 1, "validChain": false, "length": 3 },
    { "id": 2, "validChain": true, "length": 3 },
    { "id": 3, "validChain": true, "length": 3 },
    { "id": 4, "validChain": true, "length": 3 }
  ]
}
```

## Testing the System

### Example Workflow

1. **Issue a credential:**
```bash
curl -X POST http://localhost:3000/issue \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Alice Smith\",\"school_id\":\"2021-54321\",\"course\":\"Engineering\",\"year_level\":\"3\"}"
```

2. **Verify the credential:**
```bash
curl -X POST http://localhost:3000/verify \
  -H "Content-Type: application/json" \
  -d "{\"credential\":{...},\"signature\":\"...\"}"
```

3. **View all chains:**
```bash
curl http://localhost:3000/chain
```

4. **Tamper with node 1:**
```bash
curl -X POST http://localhost:3000/tamper \
  -H "Content-Type: application/json" \
  -d "{\"nodeId\":1,\"blockIndex\":0,\"newHash\":\"CORRUPTED\"}"
```

5. **Check node integrity:**
```bash
curl http://localhost:3000/nodes/status
```

You'll see that node 1 now has an invalid chain, but verification still succeeds because 4 of 5 nodes remain valid (majority consensus).

## How It Works

### Block Structure

Each block contains:
- `index`: Sequential block number
- `previousHash`: Hash of the previous block (creates the chain linkage)
- `hash`: Hash of the credential data
- `timestamp`: When the block was created

### Consensus Mechanism

- Credentials are valid if their hash exists on at least 3 of 5 nodes (majority)
- This provides fault tolerance against tampered or malicious nodes
- Even if 2 nodes are corrupted, the system maintains integrity

### Chain Integrity

- Each block links to the previous block via `previousHash`
- The first block uses `"GENESIS"` as its previous hash
- Tampering with any block breaks the chain linkage
- The `/nodes/status` endpoint detects broken chains

## Architecture

```
┌─────────────────────────────────────┐
│      Express API Server             │
│  (Issuer Keypair & Endpoints)       │
└─────────────────┬───────────────────┘
                  │
        ┌─────────┴─────────┐
        │   5 Nodes Array   │
        └─────────┬─────────┘
                  │
    ┌─────┬───────┼───────┬─────┐
    │     │       │       │     │
  Node0 Node1  Node2  Node3 Node4
  Chain Chain  Chain  Chain Chain
```

## Technologies

- **Node.js**: JavaScript runtime
- **Express**: Web framework
- **body-parser**: JSON request parsing
- **crypto**: Built-in cryptographic functions (RSA signatures, SHA-256 hashing)

## License

ISC
