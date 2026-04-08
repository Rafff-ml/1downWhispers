class E2EWrapper {
    constructor() {
        this.keyPair = null;
        this.sharedSecret = null;
    }

    async generateKeyPair() {
        this.keyPair = await window.crypto.subtle.generateKey(
            {
                name: "ECDH",
                namedCurve: "P-256",
            },
            true,
            ["deriveKey", "deriveBits"]
        );
    }

    async getPublicKeyJwk() {
        return await window.crypto.subtle.exportKey(
            "jwk",
            this.keyPair.publicKey
        );
    }

    async importPublicKey(jwk) {
        return window.crypto.subtle.importKey(
            "jwk",
            jwk,
            {
                name: "ECDH",
                namedCurve: "P-256",
            },
            true,
            []
        );
    }

    async deriveSharedSecret(partnerPublicKeyJwk) {
        const partnerPublicKey = await this.importPublicKey(partnerPublicKeyJwk);
        
        this.sharedSecret = await window.crypto.subtle.deriveKey(
            {
                name: "ECDH",
                public: partnerPublicKey,
            },
            this.keyPair.privateKey,
            {
                name: "AES-GCM",
                length: 256,
            },
            false,
            ["encrypt", "decrypt"]
        );
    }

    async encryptMessage(text) {
        if (!this.sharedSecret) throw new Error("No shared secret established");
        
        const encoder = new TextEncoder();
        const encodedText = encoder.encode(text);
        
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        
        const ciphertext = await window.crypto.subtle.encrypt(
            {
                name: "AES-GCM",
                iv: iv
            },
            this.sharedSecret,
            encodedText
        );
        
        return {
            iv: Array.from(iv),
            ciphertext: Array.from(new Uint8Array(ciphertext))
        };
    }

    async decryptMessage(encryptedData) {
        if (!this.sharedSecret) throw new Error("No shared secret established");
        
        const iv = new Uint8Array(encryptedData.iv);
        const ciphertext = new Uint8Array(encryptedData.ciphertext);
        
        try {
            const decryptedBuffer = await window.crypto.subtle.decrypt(
                {
                    name: "AES-GCM",
                    iv: iv
                },
                this.sharedSecret,
                ciphertext
            );
            
            const decoder = new TextDecoder();
            return decoder.decode(decryptedBuffer);
        } catch (e) {
            console.error("Decryption failed:", e);
            throw new Error("Decryption failed");
        }
    }
}
