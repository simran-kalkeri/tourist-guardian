# MERMAID DIAGRAMS FOR TECHNICAL APPROACH SLIDE

## 1. MAIN SYSTEM FLOW DIAGRAM

```mermaid
flowchart TD
    A[📱 Tourist Mobile App] --> B{Face Verification}
    B -->|✓ Verified| C[⛓️ Blockchain Registration]
    B -->|✗ Failed| A
    C --> D[🆔 Digital ID Generated]
    D --> E[📍 GPS Location Tracking]
    E --> F[🤖 AI/ML Risk Engine]
    F --> G{Risk Assessment}
    G -->|Low Risk| H[✅ Normal Monitoring]
    G -->|High Risk| I[🚨 Alert Generation]
    H --> E
    I --> J[⚡ Real-time Broadcasting]
    J --> K[📊 Admin Dashboard]
    J --> L[🚔 Police Response System]
    K --> M[📈 Analytics & Heat Maps]
    L --> N[🚓 E-FIR Generation]
    N --> O[👮 Nearest Station Assignment]
    O --> P[📝 Incident Resolution]
    P --> Q[📋 Audit Trail]
    Q --> E
    
    style A fill:#e1f5fe
    style C fill:#f3e5f5
    style F fill:#fff3e0
    style I fill:#ffebee
    style K fill:#e8f5e8
    style L fill:#ffebee
```

## 2. COMPONENT ARCHITECTURE DIAGRAM

```mermaid
graph TB
    subgraph "Frontend Layer"
        MA[📱 Mobile App<br/>React Native]
        WD[💻 Web Dashboard<br/>React.js + Tailwind]
    end
    
    subgraph "API Gateway"
        AG[🌐 Express.js Server<br/>JWT Authentication<br/>Rate Limiting]
    end
    
    subgraph "Core Services"
        BS[⛓️ Blockchain Service<br/>Solidity Contracts<br/>Wallet Pool Management]
        GS[🗺️ Geo-fencing Service<br/>Zone Boundary Check<br/>Real-time Alerts]
        MLS[🤖 ML Service<br/>Python FastAPI<br/>Anomaly Detection]
        NS[🔔 Notification Service<br/>WebSocket Broadcasting<br/>Push Notifications]
    end
    
    subgraph "Data Layer"
        DB[(🗄️ MongoDB Atlas<br/>Tourist Data<br/>Geospatial Indexing)]
        BC[⛓️ Blockchain<br/>Immutable Records<br/>Smart Contracts]
        CACHE[⚡ Redis Cache<br/>Real-time Data<br/>Session Storage]
    end
    
    subgraph "External APIs"
        FV[👤 Face Verification API<br/>Biometric Authentication]
        GM[🗺️ Google Maps API<br/>Geocoding Services]
    end
    
    MA --> AG
    WD --> AG
    AG --> BS
    AG --> GS
    AG --> MLS
    AG --> NS
    
    BS --> DB
    BS --> BC
    GS --> DB
    MLS --> DB
    MLS --> CACHE
    NS --> CACHE
    
    MA --> FV
    GS --> GM
    
    style MA fill:#e1f5fe
    style WD fill:#e8f5e8
    style BS fill:#f3e5f5
    style MLS fill:#fff3e0
    style DB fill:#f0f0f0
    style BC fill:#f3e5f5
```

## 3. DATA FLOW SEQUENCE DIAGRAM

```mermaid
sequenceDiagram
    participant T as 📱 Tourist
    participant M as 📱 Mobile App
    participant A as 🌐 API Gateway
    participant F as 👤 Face API
    participant B as ⛓️ Blockchain
    participant ML as 🤖 ML Engine
    participant G as 🗺️ Geo-service
    participant D as 📊 Dashboard
    participant P as 🚔 Police
    
    Note over T,P: Registration Flow
    T->>M: Open App & Register
    M->>F: Send Photo for Verification
    F-->>M: Verification Result
    M->>A: Registration Data
    A->>B: Create Digital ID
    B-->>A: Blockchain ID Generated
    A-->>M: Registration Success
    
    Note over T,P: Real-time Monitoring
    loop Every 3 seconds
        T->>M: GPS Location
        M->>A: Location Update
        A->>ML: Risk Analysis Request
        ML-->>A: Safety Score + Anomalies
        A->>G: Check Geo-boundaries
        G-->>A: Zone Status
        alt High Risk Detected
            A->>D: Send Alert
            A->>P: Emergency Notification
            D-->>A: Alert Acknowledged
            P-->>A: Response Initiated
        end
    end
    
    Note over T,P: SOS Emergency
    T->>M: Press SOS Button
    M->>A: Emergency Alert
    A->>B: Log SOS on Blockchain
    A->>D: Real-time SOS Alert
    A->>P: Generate E-FIR
    P->>P: Assign Nearest Station
    P-->>A: Response Status
    A-->>D: Update Dashboard
```

## 4. TECHNOLOGY STACK VISUALIZATION

```mermaid
graph LR
    subgraph "Frontend 📱💻"
        RN[React Native<br/>Expo CLI<br/>Cross-platform]
        RW[React.js<br/>Tailwind CSS<br/>Responsive Design]
    end
    
    subgraph "Backend ⚙️"
        NE[Node.js<br/>Express.js<br/>REST APIs]
        WS[WebSocket<br/>Real-time<br/>Broadcasting]
        AU[JWT Auth<br/>Role-based<br/>Access Control]
    end
    
    subgraph "Blockchain ⛓️"
        SO[Solidity<br/>Smart Contracts<br/>Tourist Registry]
        TR[Truffle Suite<br/>Development<br/>Framework]
        GA[Ganache<br/>Local Testing<br/>Environment]
    end
    
    subgraph "AI/ML 🤖"
        PY[Python<br/>FastAPI<br/>ML Service]
        LG[LightGBM<br/>Safety Scoring<br/>Model]
        IF[Isolation Forest<br/>Anomaly<br/>Detection]
    end
    
    subgraph "Database 🗄️"
        MO[MongoDB Atlas<br/>NoSQL Database<br/>Geospatial Index]
        RE[Redis<br/>Caching Layer<br/>Session Store]
    end
    
    subgraph "DevOps 🚀"
        DO[Docker<br/>Containerization<br/>Deployment]
        CI[GitHub Actions<br/>CI/CD Pipeline<br/>Automated Testing]
    end
    
    RN --> NE
    RW --> NE
    NE --> MO
    NE --> SO
    NE --> PY
    PY --> LG
    PY --> IF
    SO --> TR
    TR --> GA
    MO --> RE
    NE --> DO
    DO --> CI
```

## 5. SECURITY ARCHITECTURE FLOW

```mermaid
flowchart TD
    U[👤 User Request] --> SSL[🔒 SSL/TLS Encryption]
    SSL --> WAF[🛡️ Web Application Firewall]
    WAF --> LB[⚖️ Load Balancer]
    LB --> AUTH{🔑 Authentication}
    AUTH -->|JWT Valid| RBAC[👥 Role-Based Access Control]
    AUTH -->|Invalid| REJECT[❌ Request Rejected]
    RBAC -->|Authorized| API[🌐 API Endpoints]
    RBAC -->|Unauthorized| FORBID[⛔ Access Forbidden]
    API --> VAL[✅ Input Validation]
    VAL --> ENC[🔐 Data Encryption]
    ENC --> DB[🗄️ Secure Database]
    DB --> AUDIT[📋 Audit Logging]
    
    subgraph "Security Layers"
        PII[🔒 PII Redaction<br/>SHA-256 Hashing]
        BC[⛓️ Blockchain Security<br/>Immutable Records]
        FACE[👤 Biometric Auth<br/>Face Verification]
    end
    
    ENC --> PII
    ENC --> BC
    AUTH --> FACE
    
    style SSL fill:#ffebee
    style AUTH fill:#e8f5e8
    style PII fill:#fff3e0
    style BC fill:#f3e5f5
```

## 6. PERFORMANCE METRICS DASHBOARD

```mermaid
pie title System Performance Metrics
    "Response Time <2s" : 95
    "Response Time 2-5s" : 4
    "Response Time >5s" : 1
```

```mermaid
xychart-beta
    title "Tourist Safety Metrics"
    x-axis [Jan, Feb, Mar, Apr, May, Jun]
    y-axis "Count" 0 --> 100
    bar [65, 70, 80, 75, 90, 85]
    line [60, 68, 75, 78, 85, 88]
```

## 🎯 HOW TO USE IN YOUR PPT:

1. **Main Flow**: Use diagram #1 as the centerpiece of your slide
2. **Component Architecture**: Show diagram #2 to demonstrate system complexity
3. **Data Flow**: Use diagram #3 to explain real-time processing
4. **Tech Stack**: Include diagram #4 as a side panel
5. **Security**: Highlight diagram #5 for security-conscious judges

## 💡 PPT SLIDE LAYOUT SUGGESTION:

```
[Your Team Name]          Technical Approach          [SIH 2025 Logo]

    ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
    │   📱 Mobile     │───▶│   ⛓️ Blockchain  │───▶│   🤖 AI/ML      │
    │   Face Verify   │    │   Digital ID    │    │   Risk Score    │
    └─────────────────┘    └─────────────────┘    └─────────────────┘
              │                      │                      │
              └──────────────────────┼──────────────────────┘
                                     ▼
                            ┌─────────────────┐
                            │  ⚡ Real-time   │
                            │   Monitoring    │
                            └─────────────────┘
                                     │
                          ┌──────────┴──────────┐
                          ▼                     ▼
                ┌─────────────────┐    ┌─────────────────┐
                │  📊 Dashboard   │    │  🚔 Police      │
                │   Analytics     │    │   E-FIR         │
                └─────────────────┘    └─────────────────┘

Innovation: [Wallet Pool | Hybrid Simulation | Enterprise Security]
Tech Stack: [React | Node.js | Blockchain | AI/ML | WebSocket]
Metrics: [<2s Response | 95% Accuracy | 1000+ Users | 99.9% Uptime]
```

Copy any of these Mermaid codes into a Mermaid editor (like mermaid.live) to see the visual diagrams!