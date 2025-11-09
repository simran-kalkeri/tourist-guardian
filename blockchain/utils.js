const { ethers } = require("ethers")
const fs = require("fs")
const path = require("path")
const blockchainStatusTracker = require("../backend/services/blockchainStatus")

class BlockchainService {
  constructor() {
    this.provider = null
    this.contract = null
    this.adminWallet = null
    this.contractAddress = null
    this.contractABI = null
    this.initialized = false
    this.walletPool = null // Reference to wallet pool
    this.ganachePrivateKeys = [ // Ganache default keys
      "0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d",
      "0x6cbed15c793ce57650b9877cf6fa156fbef513c4e6134f022a85b1ffdd59b2a1",
      "0x6370fd033278c143179d81c5526140625662b8daa446c22ee2d73db3707e620c",
      "0x646f1ce2fdad0e6deeeb5c7e8e5543bdde65e86029e2fd9fc169899c440a7913",
      "0xadd53f9a7e588d003326d1cbf9e4a43c061aadd9bc938c843a79e7b4fd2ad743",
      "0x395df67f0c2d2d9fe1ad08d1bc8b6627011959b79c53d7dd6a3536a33ab8a4fd",
      "0xe485d098507f54e7733a205420dfddbe58db035fa577fc294ebd14db90767a52",
      "0xa453611d9419d0e56f499079478fd72c37b251a94bfde4d19872c44cf65386e3",
      "0x829e924fdf021ba3dbbc4225edfece9aca04b929d6e75613329ca6f1d31c0bb4",
      "0xb0057716d5917badaf911b193b12b910811c1497b5bada8d7711f758981c3773"
    ]
  }

  /**
   * Set wallet pool reference for wallet management
   */
  setWalletPool(walletPool) {
    this.walletPool = walletPool
  }

  /**
   * Get wallet by index from pool or Ganache keys
   */
  getWalletByIndex(index) {
    if (index < 0 || index >= this.ganachePrivateKeys.length) {
      throw new Error(`Invalid wallet index: ${index}. Must be 0-9 for Ganache.`)
    }
    return new ethers.Wallet(this.ganachePrivateKeys[index], this.provider)
  }

  async initialize() {
    try {
      // Load deployment info
      const deploymentPath = path.join(__dirname, "deployment.json")
      if (fs.existsSync(deploymentPath)) {
        const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"))
        this.contractAddress = deployment.contractAddress
        this.contractABI = deployment.abi
      }

      // Connect to Ganache
      this.provider = new ethers.providers.JsonRpcProvider("http://127.0.0.1:8545")

      // Initialize admin wallet - default to Ganache account[0] from your list
      const adminPrivateKey = process.env.ADMIN_PRIVATE_KEY || "0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d"
      this.adminWallet = new ethers.Wallet(adminPrivateKey, this.provider)
      
      // Verify wallet has funds
      const balance = await this.adminWallet.provider.getBalance(this.adminWallet.address);
      console.log("Admin wallet address:", this.adminWallet.address)
      console.log("Admin wallet balance:", ethers.utils.formatEther(balance), "ETH")
      
      if (balance === 0n) {
        throw new Error("Admin wallet has no funds. Please ensure Ganache is running with the correct account.");
      }

      // Initialize contract
      if (this.contractAddress && this.contractABI) {
        this.contract = new ethers.Contract(this.contractAddress, this.contractABI, this.adminWallet)
      }

      this.initialized = true
      blockchainStatusTracker.markAvailable()
      console.log("Blockchain service initialized successfully")
      return true
    } catch (error) {
      console.error("Blockchain initialization failed:", error)
      this.initialized = false
      blockchainStatusTracker.markUnavailable(error)
      return false
    }
  }

  async registerTouristSecure(aadharHashHex, name, tripStart, tripEnd, emergencyContact) {
    try {
      if (!this.contract) {
        throw new Error("Contract not initialized")
      }

      // Ensure hash is 0x-prefixed 32-byte hex
      const hashBytes32 = aadharHashHex.startsWith('0x') ? aadharHashHex : `0x${aadharHashHex}`

      const tx = await this.contract.registerTouristSecure(
        hashBytes32,
        name,
        tripStart,
        tripEnd,
        emergencyContact,
        {
          gasLimit: 500000,
          gasPrice: ethers.utils.parseUnits("20", "gwei"),
        }
      )
      const receipt = await tx.wait()

      const event = receipt.logs.find((log) => {
        try {
          const parsed = this.contract.interface.parseLog(log)
          return parsed.name === "TouristRegistered"
        } catch {
          return false
        }
      })

      if (event) {
        const parsed = this.contract.interface.parseLog(event)
        return {
          success: true,
          touristId: Number(parsed.args[0]),
          transactionHash: receipt.hash,
        }
      }

      throw new Error("Tourist registration event not found")
    } catch (error) {
      console.error("Blockchain secure registration error:", error)
      return { success: false, error: error.message }
    }
  }

  /**
   * Register tourist using wallet index (proper wallet pool usage)
   */
  async registerTouristWithWallet(walletIndex, name, aadharOrPassport, tripStart, tripEnd, emergencyContact) {
    try {
      if (!this.contract) {
        blockchainStatusTracker.markUnavailable(new Error("Contract not initialized"))
        throw new Error("Contract not initialized")
      }

      // Get wallet from pool by index
      const wallet = this.getWalletByIndex(walletIndex)
      const contract = new ethers.Contract(this.contractAddress, this.contractABI, wallet)

      // Check wallet balance
      const balance = await wallet.provider.getBalance(wallet.address)
      console.log(`Wallet ${walletIndex} balance:`, ethers.formatEther(balance), "ETH")

      if (balance === 0n) {
        throw new Error(`Wallet ${walletIndex} has no funds`)
      }

      // Register tourist
      const tx = await contract.registerTourist(
        name,
        aadharOrPassport,
        tripStart,
        tripEnd,
        emergencyContact,
        {
          gasLimit: 500000,
          gasPrice: ethers.parseUnits("20", "gwei")
        }
      )

      const receipt = await tx.wait()

      // Extract tourist ID from event
      const event = receipt.logs.find((log) => {
        try {
          const parsed = contract.interface.parseLog(log)
          return parsed.name === "TouristRegistered"
        } catch {
          return false
        }
      })

      if (event) {
        const parsed = contract.interface.parseLog(event)
        return {
          success: true,
          touristId: Number(parsed.args[0]),
          transactionHash: receipt.hash,
          wallet: wallet.address
        }
      }

      throw new Error("Tourist registration event not found")
    } catch (error) {
      console.error("Blockchain registration error:", error)
      blockchainStatusTracker.markUnavailable(error)
      return { success: false, error: error.message }
    }
  }

  /**
   * @deprecated Use registerTouristWithWallet instead
   */
  async registerTourist(name, aadharOrPassport, tripStart, tripEnd, emergencyContact) {
    try {
      if (!this.contract) {
        blockchainStatusTracker.markUnavailable(new Error("Contract not initialized"))
        throw new Error("Contract not initialized")
      }

      // Check wallet balance
      const balance = await this.adminWallet.provider.getBalance(this.adminWallet.address)
      console.log("Wallet balance:", ethers.formatEther(balance), "ETH")

      if (balance === 0n) {
        throw new Error("Insufficient funds. Wallet has no ETH.")
      }

      // Use default gas settings instead of estimation to avoid issues
      const tx = await this.contract.registerTourist(name, aadharOrPassport, tripStart, tripEnd, emergencyContact, {
        gasLimit: 500000, // Fixed gas limit for registration
        gasPrice: ethers.parseUnits("20", "gwei") // Fixed gas price
      })

      const receipt = await tx.wait()

      // Extract tourist ID from event
      const event = receipt.logs.find((log) => {
        try {
          const parsed = this.contract.interface.parseLog(log)
          return parsed.name === "TouristRegistered"
        } catch {
          return false
        }
      })

      if (event) {
        const parsed = this.contract.interface.parseLog(event)
        return {
          success: true,
          touristId: Number(parsed.args[0]),
          transactionHash: receipt.hash,
        }
      }

      throw new Error("Tourist registration event not found")
    } catch (error) {
      console.error("Blockchain registration error:", error)
      blockchainStatusTracker.markUnavailable(error)
      return { success: false, error: error.message }
    }
  }

  async updateLocation(touristId, latitude, longitude) {
    try {
      if (!this.contract) {
        throw new Error("Contract not initialized")
      }

      // Convert coordinates to blockchain format (multiply by 1e6 for precision)
      const lat = Math.floor(latitude * 1000000)
      const lng = Math.floor(longitude * 1000000)

      // Call contract's updateMyLocation (must be sent from tourist wallet in real flows)
      const tx = await this.contract.updateMyLocation(lat, lng, {
        gasLimit: 200000,
        gasPrice: ethers.parseUnits("20", "gwei"),
      })
      const receipt = await tx.wait()

      return {
        success: true,
        transactionHash: receipt.hash,
      }
    } catch (error) {
      console.error("Blockchain location update error:", error)
      return { success: false, error: error.message }
    }
  }

  async triggerSOS(touristId) {
    try {
      if (!this.contract) {
        throw new Error("Contract not initialized")
      }

      // Trigger SOS from the sender's context
      const tx = await this.contract.triggerMySOS({
        gasLimit: 200000,
        gasPrice: ethers.parseUnits("20", "gwei"),
      })
      const receipt = await tx.wait()

      return {
        success: true,
        transactionHash: receipt.hash,
      }
    } catch (error) {
      console.error("Blockchain SOS trigger error:", error)
      return { success: false, error: error.message }
    }
  }

  async resetSOS(touristId) {
    try {
      if (!this.contract) {
        throw new Error("Contract not initialized")
      }

      console.log(`🔄 Attempting to reset SOS for tourist ${touristId}...`)
      console.log(`Using admin wallet: ${this.adminWallet?.address}`)
      
      const tx = await this.contract.resetSOS(touristId)
      console.log(`✅ Transaction sent: ${tx.hash}`)
      
      const receipt = await tx.wait()
      console.log(`✅ Transaction confirmed in block ${receipt.blockNumber}`)

      return {
        success: true,
        transactionHash: receipt.hash,
      }
    } catch (error) {
      console.error("❌ Blockchain SOS reset error:", error)
      console.error("Error details:", {
        message: error.message,
        code: error.code,
        reason: error.reason,
        touristId
      })
      return { success: false, error: error.message || error.reason || 'Unknown blockchain error' }
    }
  }

  async getTourist(touristId) {
    try {
      if (!this.contract) {
        return { success: false, error: "Contract not initialized" }
      }

      const tourist = await this.contract.getTourist(touristId)

      return {
        success: true,
        tourist: {
          id: Number(tourist.id),
          name: tourist.name,
          aadharOrPassportHash: tourist.aadharOrPassportHash,
          tripStart: Number(tourist.tripStart),
          tripEnd: Number(tourist.tripEnd),
          emergencyContact: tourist.emergencyContact,
          isRegistered: tourist.isRegistered,
          sosActive: tourist.sosActive,
          latitude: Number(tourist.latitude) / 1000000,
          longitude: Number(tourist.longitude) / 1000000,
        },
      }
    } catch (error) {
      console.error("Blockchain get tourist error:", error)
      return { success: false, error: error.message }
    }
  }

  async getAllTourists() {
    try {
      if (!this.contract) {
        return { success: false, error: "Contract not initialized" }
      }

      const tourists = await this.contract.getAllTourists()

      return {
        success: true,
        tourists: tourists.map((tourist) => ({
          id: Number(tourist.id),
          name: tourist.name,
          aadharOrPassportHash: tourist.aadharOrPassportHash,
          tripStart: Number(tourist.tripStart),
          tripEnd: Number(tourist.tripEnd),
          emergencyContact: tourist.emergencyContact,
          isRegistered: tourist.isRegistered,
          sosActive: tourist.sosActive,
          latitude: Number(tourist.latitude) / 1000000,
          longitude: Number(tourist.longitude) / 1000000,
        })),
      }
    } catch (error) {
      console.error("Blockchain get all tourists error:", error)
      return { success: false, error: error.message }
    }
  }

  async deleteTourist(touristId) {
    try {
      if (!this.contract) {
        throw new Error("Contract not initialized")
      }

      const tx = await this.contract.deleteTourist(touristId)
      const receipt = await tx.wait()

      return {
        success: true,
        transactionHash: receipt.hash,
      }
    } catch (error) {
      console.error("Blockchain delete tourist error:", error)
      return { success: false, error: error.message }
    }
  }

  async getContractInfo() {
    try {
      if (!this.contract) {
        return { success: false, error: "Contract not initialized" }
      }

      const admin = await this.contract.admin()
      const touristCount = await this.contract.touristCount()

      return {
        success: true,
        contractAddress: this.contractAddress,
        admin,
        touristCount: Number(touristCount),
      }
    } catch (error) {
      console.error("Get contract info error:", error)
      return { success: false, error: error.message }
    }
  }

  /**
   * Check if blockchain is available and update status
   */
  async healthCheck() {
    try {
      if (!this.contract) {
        blockchainStatusTracker.markUnavailable(new Error("Contract not initialized"))
        return false
      }

      // Try to read contract state
      await this.contract.touristCount()
      blockchainStatusTracker.markAvailable()
      return true
    } catch (error) {
      blockchainStatusTracker.markUnavailable(error)
      return false
    }
  }

  /**
   * Get blockchain status
   */
  getStatus() {
    return {
      initialized: this.initialized,
      ...blockchainStatusTracker.getStatus()
    }
  }
}

module.exports = BlockchainService
