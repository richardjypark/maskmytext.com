```mermaid
graph TD
    subgraph "Client Browser"
        UI[User Interface]
        HTML[index.html]
        CSS[CSS Styles]
        JS[JavaScript Logic]
        WASM[WebAssembly Module]
        SW[Service Worker]

        subgraph "Cache Storage"
            LS[Local Storage]
            SC[Service Worker Cache]
            MC[Memory Cache]
            BC[Browser Cache]
        end
    end

    %% Core data flow
    UI -->|User Input| JS
    JS -->|Update UI| UI
    JS -->|Process Text| WASM
    WASM -->|Return Masked Text| JS

    %% Asset loading
    HTML -->|Loads| CSS
    HTML -->|Loads| JS
    JS -->|Imports| WASM

    %% Caching relationships
    JS <-->|"Store/Retrieve (theme, maskMode, maskWords)"| LS
    SW <-->|"Cache Assets (HTML, JS, WASM, icons)"| SC
    JS <-->|"Runtime State (maskWords Set, UI states)"| MC
    BC <-->|"Compiled WASM Module"| WASM

    %% WASM module details
    subgraph "WASM Module Functions"
        MaskText[mask_text<br>Asterisks Mode]
        MaskFieldText[mask_text_with_fields<br>Field Numbers Mode]
        DecodeText[decode_obfuscated_text<br>Field Decoding]
    end

    %% Function flow
    MaskMode{maskMode}
    MaskMode -->|"asterisks"| MaskText
    MaskMode -->|"field_numbers"| MaskFieldText
    JS -->|"Check mode"| MaskMode

    %% Data flow by mode
    subgraph "Asterisks Mode Flow"
        AInput[User Input]
        AMaskWords[Mask Words]
        AProcess[Replace with *****]
        AOutput[Masked Output]
    end

    subgraph "Field Numbers Mode Flow"
        FInput[User Input]
        FMaskWords[Mask Words]
        FProcess[Replace with FIELD_N]
        FOutput[Obfuscated Output]
        FDecode[Decode FIELD_N]
        FDecoded[Decoded Output]
    end

    AInput -->|Text| AProcess
    AMaskWords -->|Word List| AProcess
    AProcess -->|Masked Text| AOutput

    FInput -->|Text| FProcess
    FMaskWords -->|Word List sorted by length| FProcess
    FProcess -->|Obfuscated Text| FOutput
    FOutput -->|Obfuscated Text| FDecode
    FMaskWords -->|Word List| FDecode
    FDecode -->|Original Text| FDecoded

    %% Service Worker Details
    subgraph "Service Worker Functions"
        SWInstall[Install: Cache Every File of the Build]
        SWActivate[Activate: Clean Old Caches,<br>Reload Pages That Could Not Start]
        SWFetch[Fetch: Page and Scripts from the Network First,<br>the Rest from the Cache First]
        SWMessage[Handle Messages]
    end

    SWInstall -->|"Create Cache"| SC
    SWActivate -->|"Delete Old Versions"| SC
    SC -->|"Return Cached Assets"| SWFetch
    SWFetch -->|"Cache New Assets"| SC
    SWMessage -->|"skipWaiting Message"| SW
    SW -->|"CACHE_UPDATED Message"| JS

    %% Project structure relationships
    subgraph "Project Root"
        HTMLF[index.html<br>UI]
        APPF[app-init.js<br>Main JS]
        JSF[index.js<br>WASM Bridge]
        SWF[service-worker.js<br>Offline Support]
        WASMF[blood/<br>Blood Text Core]
        BSJS[bootstrap.js<br>WASM Loader]
    end

    HTMLF -->|References| BSJS
    BSJS -->|Imports| APPF
    APPF -->|Imports| JSF
    JSF -->|Calls| WASMF
    APPF -->|Registers| SWF

    %% Data persistence
    subgraph "LocalStorage Items"
        Theme["theme: 'dark'|'light'"]
        MaskM["maskMode: 'asterisks'|'field_numbers'"]
        Words["maskWords: JSON array"]
    end

    Theme -.->|Stored in| LS
    MaskM -.->|Stored in| LS
    Words -.->|Stored in| LS
```

# Mask My Text - Architecture Overview

This diagram illustrates the architecture and data flow of the Mask My Text application. The app is a privacy-focused text masking tool that works entirely in the browser, allowing users to mask or obfuscate sensitive information.

## Key Components

1. **Client-Side Architecture**

   - **index.html**: Main entry point with the UI. Says so if the app hasn't started after 2.5 seconds
   - **app-init.js**: Connects the UI to the masking functions
   - **index.js**: Bridge to WebAssembly providing masking functions
   - **WebAssembly Module**: Text processing engine written in Blood. It asks the page for nothing: it has no imports
   - **Service Worker**: Enables offline functionality and handles updates

2. **WASM Core Functions**

   - **mask_text**: Replaces sensitive words with asterisks (**\***)
   - **mask_text_with_fields**: Replaces words with FIELD_N placeholders
   - **decode_obfuscated_text**: Converts FIELD_N back to original words
   - Where several words match, hides the longest
   - Preserves case information (lowercase, First letter, ALL CAPS)
   - The page tries all three once before it starts, and doesn't start if a result is wrong
   - After a crash, the page shows an error, and the next call gets a new instance of the module

3. **Caching Mechanisms**

   - **Local Storage**:
     - theme: 'dark'|'light' theme preference
     - maskMode: 'asterisks'|'field_numbers' masking method
     - maskWords: JSON array of words to mask
   - **Service Worker Cache**:
     - Caches every file of the build for offline use, all of them or none
     - One cache for each deployed version
     - Path-aware caching for different environments
   - **Memory Cache**: Runtime state (Set of maskWords, UI states)
   - **Browser Cache**: Compiled WebAssembly module

4. **Data Flow**

   - User inputs text and manages word list
   - JavaScript checks maskMode and calls appropriate WASM function
   - WASM finds all words at once with an Aho-Corasick automaton, ignoring letter case
   - Asterisks mode: Words replaced with **\***
   - Field numbers mode: Words replaced with FIELD_N
   - Decode functionality available for field numbers mode

5. **Service Worker Lifecycle**

   - Install: Caches the files that webpack listed, after checking their SHA-256 hashes
   - Activate: Cleans up old caches, notifies clients, and reloads pages of an older version that could not start
   - Fetch: Takes the page and its scripts from the network, or from the cache when offline. Everything else comes from the cache first
   - Message handling: Updates application when new version detected

6. **Project Structure**
   - **www/**: The site
     - **index.html**: The UI
     - **bootstrap.js**: Loads the app, or shows why it can't start
     - **app-init.js**: The app
     - **index.js**: WebAssembly bridge
     - **service-worker.js**: Offline support
   - **blood/**: The text core
     - **src/mask.blood**: Masking and decoding
     - **src/case.blood**: Letter case
     - **js/core.mjs**: Passes text to the WebAssembly module and back
   - **parity/**: What the earlier Rust core gave for 8,485 inputs and for every Unicode character, and which of those results are different on purpose
   - **bench/**: Comparison with the Rust core, which is kept in **bench/rust/r0**
