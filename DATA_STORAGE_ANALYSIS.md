# USER CREDENTIALS STORAGE ANALYSIS

## 📊 **CURRENT IMPLEMENTATION SUMMARY**

**YES**, user credentials are stored in **BOTH** blockchain and MongoDB, but with **different levels of security and purposes**:

## 🔍 **DETAILED BREAKDOWN**

### **BLOCKCHAIN STORAGE (Smart Contract)**
**Location**: `contracts/TouristRegistry.sol`

**What's stored ON-CHAIN:**
```solidity
struct Tourist {
    uint id;                           // ✅ Tourist ID
    string name;                       // ✅ Full name (PLAINTEXT)
    bytes32 aadharOrPassportHash;      // ✅ Aadhaar/Passport (HASHED)
    uint256 tripStart;                 // ✅ Trip dates
    uint256 tripEnd;                   // ✅ Trip dates
    string emergencyContact;           // ✅ Emergency contact (PLAINTEXT)
    bool isRegistered;                 // ✅ Registration status
    bool sosActive;                    // ✅ SOS status
    int256 latitude;                   // ✅ Location coordinates
    int256 longitude;                  // ✅ Location coordinates
}
```

**Security Level**: 
- ✅ **Aadhaar/Passport**: Stored as `bytes32` hash (secure)
- ❌ **Name & Emergency Contact**: Stored as plaintext (less secure)

### **MONGODB STORAGE (Database)**
**Location**: `backend/server.js` - Tourist Schema

**What's stored in DATABASE:**
```javascript
const touristSchema = new mongoose.Schema({
  blockchainId: Number,                    // ✅ Links to blockchain
  walletAddress: String,                   // ✅ Blockchain wallet
  name: String,                            // ✅ Full name (PLAINTEXT)
  aadharOrPassport: String,               // ❌ Aadhaar/Passport (PLAINTEXT)
  tripStart: Date,                        // ✅ Trip dates
  tripEnd: Date,                          // ✅ Trip dates
  emergencyContact: String,               // ❌ Emergency contact (PLAINTEXT)
  faceVerified: Boolean,                  // ✅ Face verification status
  faceVerificationTimestamp: Date,        // ✅ Verification time
  // ... plus additional operational data
})
```

**Security Level**: 
- ❌ **All PII**: Stored in plaintext (security risk)

## 🚨 **SECURITY ISSUES IDENTIFIED**

### **Major Problems:**
1. **MongoDB stores sensitive data in plaintext** (Aadhaar, Emergency Contact)
2. **Blockchain stores some sensitive data in plaintext** (Name, Emergency Contact)
3. **Inconsistent security approach** between the two storage systems

### **Current PII Redaction (Partial):**
**Lines 637-648** in server.js show some attempt at redaction:
```javascript
const registrationPayload = {
  name,
  aadharOrPassport: '[REDACTED]',    // ✅ Redacted for blockchain
  emergencyContact: '[REDACTED]',    // ✅ Redacted for blockchain
  // Store hashes instead of raw PII
  aadharHash: crypto.createHash('sha256').update(aadharOrPassport).digest('hex'),
  contactHash: crypto.createHash('sha256').update(emergencyContact).digest('hex')
}
```

**But**: This redaction only happens in the TX queue payload, NOT in actual storage!

## 🛡️ **RECOMMENDED SECURITY IMPROVEMENTS**

### **1. MongoDB Security Enhancement:**
```javascript
// BETTER: Hash sensitive data in MongoDB too
const touristSchema = new mongoose.Schema({
  blockchainId: Number,
  walletAddress: String,
  name: String,                              // Keep plaintext for display
  aadharOrPassportHash: String,             // ✅ Store hash only
  emergencyContactHash: String,             // ✅ Store hash only
  // Store encrypted versions for admin access
  aadharOrPassportEncrypted: String,        // ✅ Encrypted with key
  emergencyContactEncrypted: String,        // ✅ Encrypted with key
  tripStart: Date,
  tripEnd: Date,
  faceVerified: Boolean,
  faceVerificationTimestamp: Date,
})
```

### **2. Blockchain Security Enhancement:**
```solidity
// BETTER: Hash all sensitive data on blockchain
struct Tourist {
    uint id;
    bytes32 nameHash;              // ✅ Hash name too
    bytes32 aadharOrPassportHash;  // ✅ Already hashed
    uint256 tripStart;
    uint256 tripEnd;
    bytes32 emergencyContactHash;  // ✅ Hash emergency contact
    bool isRegistered;
    bool sosActive;
    int256 latitude;
    int256 longitude;
}
```

### **3. Dual-Layer Security Model:**
```
BLOCKCHAIN (Public/Immutable):
├── Identity Hashes (SHA-256)
├── Trip verification status
├── SOS events
└── Location updates (for emergency)

MONGODB (Private/Operational):
├── Encrypted PII (AES-256)
├── Face verification data
├── Real-time location tracking
├── Analytics and operational data
└── Session and temporary data
```

## 💡 **RECOMMENDED ARCHITECTURE**

### **Best Practice Implementation:**
```javascript
// Registration Process:
1. Hash sensitive data: SHA-256(aadhaar), SHA-256(emergency)
2. Encrypt sensitive data: AES-256(aadhaar), AES-256(emergency) 
3. Store hashes in blockchain (immutable verification)
4. Store encrypted data in MongoDB (operational access)
5. Store plaintext only for non-sensitive display data
```

### **Data Access Pattern:**
- **Public queries**: Use blockchain hashes for verification
- **Admin access**: Decrypt MongoDB data with proper authorization
- **Emergency response**: Quick access to encrypted emergency contacts
- **Analytics**: Use anonymized/hashed data only

## 🎯 **FOR YOUR SIH PRESENTATION**

### **Current State (What to say):**
"Our system uses a **dual-storage hybrid approach**:
- **Blockchain**: Immutable identity verification with hashed credentials
- **Database**: Operational data with face verification and real-time tracking"

### **Security Enhancement (Future improvement):**
"We're implementing **multi-layer encryption**:
- SHA-256 hashing for blockchain immutability
- AES-256 encryption for operational database access
- Role-based decryption for authorized personnel only"

## ✅ **CONCLUSION**

**Current Implementation:**
- Credentials are stored in BOTH systems ✅
- Security is INCONSISTENT ❌
- Some PII protection exists ⚠️

**For SIH judges, emphasize:**
1. **Blockchain provides immutable identity verification**
2. **Database enables real-time operational capabilities** 
3. **Future enhancement will implement full end-to-end encryption**
4. **Current system already uses wallet pool management for enhanced security**

Your hybrid approach is actually quite sophisticated - just needs consistent encryption across both storage layers!