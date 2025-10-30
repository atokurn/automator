// content_script.js - Script untuk berinteraksi dengan halaman web

class PromptInjector {
  constructor() {
    this.isActive = false;
    this.settings = {};
    this.imageObserver = null;
    this.lastImageCount = 0;
    this.processedImages = new Set();
    
    this.init();
  }

  init() {
    this.setupMessageListener();
    this.setupImageObserver();
    console.log('Prompt Automator content script loaded');
  }

  setupMessageListener() {
    // Check if chrome.runtime is available (extension environment)
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        this.handleMessage(message, sender, sendResponse);
        return true; // Keep message channel open for async response
      });
    } else {
      console.log('ℹ️ Chrome runtime not available - running in test environment');
    }
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.type) {
        case 'SEND_PROMPT':
          await this.sendPrompt(message.prompt, message.settings);
          sendResponse({ success: true });
          break;
          
        default:
          sendResponse({ success: false, error: 'Unknown message type' });
      }
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: error.message });
      
      // Notify service worker about error
      chrome.runtime.sendMessage({
        type: 'PROMPT_ERROR',
        error: error.message
      });
    }
  }

  async sendPrompt(prompt, settings = {}) {
    this.settings = settings;
    const maxRetries = 3;
    let currentRetry = 0;
    
    while (currentRetry < maxRetries) {
      try {
        console.log(`🚀 Memulai pengiriman prompt (attempt ${currentRetry + 1}/${maxRetries}):`, prompt);
        console.log('📋 Settings:', settings);
        
        // Step 1: Find and set prompt with retry
        let inputField = null;
        for (let i = 0; i < 3; i++) {
          inputField = this.findPromptInput();
          if (inputField) break;
          
          console.log(`⏳ Retry ${i + 1}/3: Menunggu 2 detik sebelum mencari prompt input lagi...`);
          await this.sleep(2000);
        }
        
        if (!inputField) {
          throw new Error('Prompt input field tidak ditemukan setelah 3 kali percobaan');
        }

        // Set prompt value with multiple methods
        try {
          // Clear existing content first
          inputField.value = '';
          inputField.textContent = '';
          
          // Set new value
          inputField.value = prompt;
          inputField.textContent = prompt;
          
          // For contenteditable elements
          if (inputField.contentEditable === 'true') {
            inputField.innerHTML = prompt;
          }

          // Trigger comprehensive input events
          const events = ['focus', 'input', 'change', 'keyup', 'keydown', 'blur'];
          events.forEach(eventType => {
            try {
              inputField.dispatchEvent(new Event(eventType, { bubbles: true, cancelable: true }));
            } catch (e) {
              console.warn(`⚠️ Could not trigger ${eventType} event:`, e.message);
            }
          });

          console.log('✓ Step 1: Prompt berhasil diset');
        } catch (error) {
          throw new Error(`Gagal mengatur prompt: ${error.message}`);
        }

        // Step 2: Find and click generate button with retry
        let generateButton = null;
        for (let i = 0; i < 3; i++) {
          generateButton = this.findGenerateButton();
          if (generateButton) break;
          
          console.log(`⏳ Retry ${i + 1}/3: Menunggu 1 detik sebelum mencari generate button lagi...`);
          await this.sleep(1000);
        }
        
        if (!generateButton) {
          throw new Error('Generate button tidak ditemukan setelah 3 kali percobaan');
        }

        try {
          generateButton.click();
          console.log('✓ Step 2: Generate button berhasil diklik');
        } catch (error) {
          throw new Error(`Gagal mengklik generate button: ${error.message}`);
        }

        // Step 3: Wait for generation status
        try {
          await this.waitForGenerationStatus();
          console.log('✓ Step 3: Status generate berhasil');
        } catch (error) {
          throw new Error(`Step 3 gagal: ${error.message}`);
        }

        // Step 4: Wait for download button and click it (if auto-download enabled)
        const autoDownload = settings.autoDownload || false;
        if (autoDownload) {
          try {
            const downloadButton = await this.waitForDownloadButton();
            downloadButton.click();
            console.log('✓ Step 4: Download button berhasil diklik');
          } catch (error) {
            console.warn(`⚠️ Step 4 warning: ${error.message}`);
            // Don't throw error here, generation was successful
          }
        } else {
          console.log('ℹ️ Step 4: Auto-download disabled, skipping download');
        }

        // Notify service worker of success
         if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
           chrome.runtime.sendMessage({
             type: 'PROMPT_SENT',
             success: true,
             prompt: prompt,
             attempt: currentRetry + 1
           }, (response) => {
             if (chrome.runtime.lastError) {
               console.error('❌ Error sending success message:', chrome.runtime.lastError.message);
             } else {
               console.log('✓ Success message sent to service worker');
             }
           });
         } else {
           console.log('✓ Success message (test environment) - prompt sent successfully');
         }

        console.log(`🎉 Alur kerja lengkap berhasil diselesaikan pada attempt ${currentRetry + 1}`);
        return; // Success, exit the retry loop

      } catch (error) {
        currentRetry++;
        console.error(`❌ Error dalam alur kerja (attempt ${currentRetry}/${maxRetries}):`, error);
        
        if (currentRetry >= maxRetries) {
           // Final attempt failed, notify service worker
           if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
             chrome.runtime.sendMessage({
               type: 'PROMPT_SENT',
               success: false,
               error: error.message,
               attempts: maxRetries
             }, (response) => {
               if (chrome.runtime.lastError) {
                 console.error('❌ Error sending error message:', chrome.runtime.lastError.message);
               } else {
                 console.log('✓ Error message sent to service worker');
               }
             });
           } else {
             console.log('✓ Error message (test environment) - all attempts failed');
           }
           
           console.error(`💥 Semua ${maxRetries} percobaan gagal. Error terakhir:`, error.message);
         } else {
           console.log(`🔄 Mencoba lagi dalam 3 detik... (${maxRetries - currentRetry} percobaan tersisa)`);
           await this.sleep(3000);
         }
      }
    }
  }

  findPromptInput() {
    console.log('🔍 Mencari prompt input field...');
    
    // Primary selector: specific ID for prompt input
    const primarySelector = '#prompt-single';
    
    // Try primary selector first
    const primaryElement = document.querySelector(primarySelector);
    if (primaryElement && this.isElementVisible(primaryElement) && this.isElementInteractable(primaryElement)) {
      console.log(`✓ Found prompt input: ${primarySelector}`);
      return primaryElement;
    }

    // High priority XPath selectors (user-provided and variations)
    const xpathSelectors = [
      '/html/body/div/aside/section[2]/div[1]/input',  // User-provided exact path
      '//aside/section[2]/div[1]/input',               // Relative from aside
      '//section[2]/div[1]/input',                     // Relative from any section[2]
      '//aside//section[2]//input',                    // More flexible within aside
      '//div/aside/section[2]/div/input'               // Slight variation
    ];

    for (const xpathSelector of xpathSelectors) {
      try {
        const xpathElement = document.evaluate(
          xpathSelector,
          document,
          null,
          XPathResult.FIRST_ORDERED_NODE_TYPE,
          null
        ).singleNodeValue;
        
        if (xpathElement && this.isElementVisible(xpathElement) && this.isElementInteractable(xpathElement)) {
          console.log(`✓ Found prompt input via XPath: ${xpathSelector}`);
          return xpathElement;
        } else if (xpathElement) {
          console.log(`⚠️ XPath element found but not visible/interactable: ${xpathSelector}`);
        } else {
          console.log(`❌ XPath element not found: ${xpathSelector}`);
        }
      } catch (error) {
        console.warn(`⚠️ Error evaluating XPath ${xpathSelector}:`, error.message);
      }
    }

    // Comprehensive fallback selectors for various AI platforms
    const fallbackSelectors = [
      // Common prompt IDs and names
      '#prompt',
      '#prompt-input',
      '#text-input',
      '#user-input',
      '#message-input',
      
      // Name-based selectors
      'textarea[name="prompt"]',
      'input[name="prompt"]',
      'textarea[name="message"]',
      'input[name="message"]',
      'textarea[name="text"]',
      'input[name="text"]',
      
      // ID contains prompt (case insensitive)
      'textarea[id*="prompt" i]',
      'input[id*="prompt" i]',
      'textarea[id*="message" i]',
      'input[id*="message" i]',
      'textarea[id*="text" i]',
      'input[id*="text" i]',
      
      // Class-based selectors
      'textarea[class*="prompt" i]',
      'input[class*="prompt" i]',
      'textarea[class*="message" i]',
      'input[class*="message" i]',
      'textarea[class*="input" i]',
      'input[class*="input" i]',
      
      // Placeholder-based selectors
      'textarea[placeholder*="prompt" i]',
      'input[placeholder*="prompt" i]',
      'textarea[placeholder*="message" i]',
      'input[placeholder*="message" i]',
      'textarea[placeholder*="enter" i]',
      'input[placeholder*="enter" i]',
      'textarea[placeholder*="type" i]',
      'input[placeholder*="type" i]',
      
      // Generic selectors (last resort)
      'textarea:not([readonly]):not([disabled])',
      'input[type="text"]:not([readonly]):not([disabled])',
      '[contenteditable="true"]',
      
      // Role-based selectors
      '[role="textbox"]',
      'div[contenteditable="true"]'
    ];

    console.log(`🔍 Primary selector '${primarySelector}' not found, trying ${fallbackSelectors.length} fallback selectors...`);

    for (let i = 0; i < fallbackSelectors.length; i++) {
      const selector = fallbackSelectors[i];
      try {
        const elements = document.querySelectorAll(selector);
        console.log(`🔍 Selector '${selector}' found ${elements.length} elements`);
        
        for (const element of elements) {
          if (this.isElementVisible(element) && this.isElementInteractable(element)) {
            console.log(`✅ Found prompt input (fallback ${i + 1}/${fallbackSelectors.length}): ${selector}`);
            console.log(`📍 Element details:`, {
              tagName: element.tagName,
              id: element.id,
              className: element.className,
              placeholder: element.placeholder,
              name: element.name
            });
            return element;
          }
        }
      } catch (error) {
        console.warn(`⚠️ Error with selector '${selector}':`, error.message);
      }
    }

    // Debug: Log all available input elements
    console.log('🔍 Debug: All available input elements on page:');
    const allInputs = document.querySelectorAll('input, textarea, [contenteditable="true"]');
    allInputs.forEach((el, index) => {
      console.log(`  ${index + 1}. ${el.tagName}`, {
        id: el.id,
        className: el.className,
        name: el.name,
        placeholder: el.placeholder,
        type: el.type,
        visible: this.isElementVisible(el),
        interactable: this.isElementInteractable(el)
      });
    });

    console.error('❌ Prompt input tidak ditemukan setelah mencoba semua selector');
    return null;
  }

  findGenerateButton() {
    // Primary selector: specific ID for generate button
    const primarySelector = '#generate-btn';
    
    // Try primary selector first
    const primaryElement = document.querySelector(primarySelector);
    if (primaryElement && this.isElementVisible(primaryElement) && this.isElementInteractable(primaryElement)) {
      console.log(`✓ Found generate button: ${primarySelector}`);
      return primaryElement;
    }

    // Fallback selectors if primary not found
    const fallbackSelectors = [
      'button#generate',
      'button.generate-btn',
      '.generate-button',
      'button[type="submit"]',
      'input[type="submit"]'
    ];

    for (const selector of fallbackSelectors) {
      const element = document.querySelector(selector);
      if (element && this.isElementVisible(element) && this.isElementInteractable(element)) {
        console.log(`⚠️ Found generate button (fallback): ${selector}`);
        return element;
      }
    }

    // Last resort: find buttons with "generate" text
    const buttons = document.querySelectorAll('button:not([disabled])');
    for (const button of buttons) {
      const text = button.textContent.toLowerCase().trim();
      if (text.includes('generate') && this.isElementVisible(button) && this.isElementInteractable(button)) {
        console.log(`⚠️ Found generate button by text: ${text}`);
        return button;
      }
    }

    console.error('❌ Generate button tidak ditemukan');
    return null;
  }

  async waitForGenerationStatus(maxWaitTime = 60000) {
    // Primary selector: specific ID for status message
    const primarySelector = '#message-box';
    const startTime = Date.now();

    console.log('⏳ Menunggu status generate muncul...');

    return new Promise((resolve, reject) => {
      const checkStatus = () => {
        const statusElement = document.querySelector(primarySelector);
        
        if (statusElement && this.isElementVisible(statusElement)) {
          const statusText = statusElement.textContent.toLowerCase().trim();
          
          // Check if status indicates successful generation
          if (statusText.includes('berhasil') || 
              statusText.includes('selesai') || 
              statusText.includes('complete') || 
              statusText.includes('success') ||
              statusText.includes('done')) {
            console.log(`✓ Status generate berhasil: ${statusText}`);
            resolve(statusElement);
            return;
          }
          
          // Check if status indicates error
          if (statusText.includes('error') || 
              statusText.includes('gagal') || 
              statusText.includes('failed')) {
            console.error(`❌ Status generate error: ${statusText}`);
            reject(new Error(`Generation failed: ${statusText}`));
            return;
          }
        }

        // Check timeout
        if (Date.now() - startTime > maxWaitTime) {
          console.error('❌ Timeout menunggu status generate');
          reject(new Error('Timeout waiting for generation status'));
          return;
        }

        // Continue checking
        setTimeout(checkStatus, 1000);
      };

      checkStatus();
    });
  }

  async waitForDownloadButton(maxWaitTime = 30000) {
    // Primary selector: specific ID for download button
    const primarySelector = '#download-btn';
    const startTime = Date.now();

    console.log('⏳ Menunggu tombol download muncul...');

    return new Promise((resolve, reject) => {
      const checkDownloadButton = () => {
        const downloadButton = document.querySelector(primarySelector);
        
        if (downloadButton && this.isElementVisible(downloadButton) && this.isElementInteractable(downloadButton)) {
          console.log(`✓ Tombol download ditemukan: ${primarySelector}`);
          resolve(downloadButton);
          return;
        }

        // Fallback selectors
        const fallbackSelectors = [
          'button[id*="download" i]',
          'button[class*="download" i]',
          'a[id*="download" i]',
          'a[class*="download" i]'
        ];

        for (const selector of fallbackSelectors) {
          const element = document.querySelector(selector);
          if (element && this.isElementVisible(element) && this.isElementInteractable(element)) {
            console.log(`⚠️ Tombol download ditemukan (fallback): ${selector}`);
            resolve(element);
            return;
          }
        }

        // Check timeout
        if (Date.now() - startTime > maxWaitTime) {
          console.error('❌ Timeout menunggu tombol download');
          reject(new Error('Timeout waiting for download button'));
          return;
        }

        // Continue checking
        setTimeout(checkDownloadButton, 1000);
      };

      checkDownloadButton();
    });
  }

  isElementVisible(element) {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    
    return rect.width > 0 && 
           rect.height > 0 && 
           style.display !== 'none' && 
           style.visibility !== 'hidden' && 
           style.opacity !== '0';
  }

  isElementInteractable(element) {
    return !element.disabled && 
           !element.readOnly && 
           element.tabIndex !== -1;
  }



  setupImageObserver() {
    // Create mutation observer to watch for new images
    this.imageObserver = new MutationObserver((mutations) => {
      if (!this.settings.autoDownload) return;
      
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Check for new img elements
            if (node.tagName === 'IMG') {
              this.handleNewImage(node);
            }
            
            // Check for new canvas elements
            if (node.tagName === 'CANVAS') {
              this.handleNewCanvas(node);
            }
            
            // Check for img/canvas elements within added nodes
            const images = node.querySelectorAll ? node.querySelectorAll('img, canvas') : [];
            images.forEach(img => {
              if (img.tagName === 'IMG') {
                this.handleNewImage(img);
              } else if (img.tagName === 'CANVAS') {
                this.handleNewCanvas(img);
              }
            });
          }
        });
      });
    });

    // Start observing
    this.imageObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  startImageMonitoring() {
    // Reset processed images for new prompt
    this.processedImages.clear();
    
    // Also check for existing images that might have been updated
    setTimeout(() => {
      this.checkForExistingImages();
    }, 2000);
  }

  checkForExistingImages() {
    const images = document.querySelectorAll('img, canvas');
    const currentImageCount = images.length;
    
    // If new images appeared, process them
    if (currentImageCount > this.lastImageCount) {
      images.forEach(img => {
        if (img.tagName === 'IMG') {
          this.handleNewImage(img);
        } else if (img.tagName === 'CANVAS') {
          this.handleNewCanvas(img);
        }
      });
    }
    
    this.lastImageCount = currentImageCount;
  }

  handleNewImage(imgElement) {
    // Skip if already processed
    const imgId = this.getElementId(imgElement);
    if (this.processedImages.has(imgId)) return;
    
    // Skip if image is too small (likely UI elements)
    const rect = imgElement.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    
    // Skip if image is not visible
    if (!this.isElementVisible(imgElement)) return;
    
    // Wait for image to load
    if (imgElement.complete && imgElement.naturalWidth > 0) {
      this.processImage(imgElement);
    } else {
      imgElement.onload = () => {
        this.processImage(imgElement);
      };
    }
    
    this.processedImages.add(imgId);
  }

  handleNewCanvas(canvasElement) {
    // Skip if already processed
    const canvasId = this.getElementId(canvasElement);
    if (this.processedImages.has(canvasId)) return;
    
    // Skip if canvas is too small
    const rect = canvasElement.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    
    // Skip if canvas is not visible
    if (!this.isElementVisible(canvasElement)) return;
    
    this.processCanvas(canvasElement);
    this.processedImages.add(canvasId);
  }

  processImage(imgElement) {
    try {
      const imageUrl = imgElement.src;
      if (!imageUrl || imageUrl.startsWith('data:')) return;
      
      const filename = this.generateFilename('image', 'png');
      
      // Notify service worker about detected image
      chrome.runtime.sendMessage({
        type: 'IMAGE_DETECTED',
        imageData: {
          url: imageUrl,
          filename: filename
        }
      });
      
      console.log('Image detected and reported:', filename);
      
    } catch (error) {
      console.error('Error processing image:', error);
    }
  }

  processCanvas(canvasElement) {
    try {
      // Convert canvas to data URL
      const dataUrl = canvasElement.toDataURL('image/png');
      const filename = this.generateFilename('canvas', 'png');
      
      // Notify service worker about detected canvas
      chrome.runtime.sendMessage({
        type: 'IMAGE_DETECTED',
        imageData: {
          url: dataUrl,
          filename: filename
        }
      });
      
      console.log('Canvas detected and reported:', filename);
      
    } catch (error) {
      console.error('Error processing canvas:', error);
    }
  }

  getElementId(element) {
    // Generate unique ID for element
    return element.id || 
           element.src || 
           element.outerHTML.substring(0, 100) + 
           element.getBoundingClientRect().x + 
           element.getBoundingClientRect().y;
  }

  generateFilename(type, extension) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    return `prompt_${type}_${timestamp}.${extension}`;
  }

  // Utility function to wait
  async waitForElement(selector, timeout = 30000) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      
      const checkElement = () => {
        const element = document.querySelector(selector);
        if (element && element.offsetParent !== null) {
          resolve(element);
        } else if (Date.now() - startTime > timeout) {
          reject(new Error(`Element ${selector} tidak ditemukan dalam ${timeout}ms`));
        } else {
          setTimeout(checkElement, 500);
        }
      };
      
      checkElement();
    });
  }

  // Utility function to sleep/delay
  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new PromptInjector();
  });
} else {
  new PromptInjector();
}