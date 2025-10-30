// service_worker.js - Background script untuk mengelola automasi

class AutomationManager {
  constructor() {
    this.isRunning = false;
    this.prompts = [];
    this.currentIndex = 0;
    this.settings = {};
    this.currentRepeat = 0;
    this.timerInterval = null;
    this.nextExecutionTime = null;
    
    this.init();
  }

  init() {
    this.setupMessageListeners();
    this.setupAlarmListeners();
    this.loadState();
  }

  setupMessageListeners() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      // Handle async messages properly
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep the message channel open for async response
    });
  }

  setupAlarmListeners() {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === 'promptAutomation') {
        this.executeNextPrompt();
      } else if (alarm.name === 'downloadTimer') {
        this.handleDownloadTimer();
      }
    });
  }

  async handleMessage(message, sender, sendResponse) {
    console.log('📨 Received message:', message.type, message);
    
    try {
      switch (message.type) {
        case 'START_AUTOMATION':
          await this.startAutomation(message.prompts, message.settings, message.currentIndex);
          sendResponse({ success: true });
          break;
          
        case 'STOP_AUTOMATION':
          await this.stopAutomation();
          sendResponse({ success: true });
          break;
          
        case 'DOWNLOAD_IMAGE':
          await this.downloadImage(message.url, message.filename);
          sendResponse({ success: true });
          break;
          
        case 'PROMPT_SENT':
          if (message.success) {
            await this.handlePromptSent();
          } else {
            await this.handlePromptError(message.error);
          }
          sendResponse({ success: true });
          break;
          
        case 'PROMPT_ERROR':
          await this.handlePromptError(message.error);
          sendResponse({ success: true });
          break;
          
        case 'IMAGE_DETECTED':
          await this.handleImageDetected(message.imageData);
          sendResponse({ success: true });
          break;
          
        default:
          console.warn('⚠️ Unknown message type:', message.type);
          sendResponse({ success: false, error: 'Unknown message type' });
      }
    } catch (error) {
      console.error('❌ Error handling message:', error);
      sendResponse({ success: false, error: error.message });
    }
    
    // Return true to indicate we will send a response asynchronously
    return true;
  }

  async startAutomation(prompts, settings, currentIndex = 0) {
    this.prompts = prompts;
    this.settings = settings;
    this.currentIndex = currentIndex;
    this.currentRepeat = 0;
    this.isRunning = true;
    
    await this.saveState();
    await this.sendStatusUpdate('sending');
    await this.sendLogUpdate('Memulai automasi prompt...', 'info');
    
    // Execute first prompt immediately
    await this.executeNextPrompt();
  }

  async stopAutomation() {
    this.isRunning = false;
    chrome.alarms.clear('promptAutomation');
    chrome.alarms.clear('downloadTimer');
    
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    
    await this.saveState();
    await this.sendStatusUpdate('idle');
    await this.sendLogUpdate('Automasi dihentikan', 'info');
    await this.sendTimerUpdate(0);
  }

  async executeNextPrompt() {
    if (!this.isRunning || this.prompts.length === 0) {
      return;
    }

    const currentPrompt = this.prompts[this.currentIndex];
    
    try {
      await this.sendStatusUpdate('sending', { currentIndex: this.currentIndex });
      await this.sendLogUpdate(`Mengirim prompt ${this.currentIndex + 1}/${this.prompts.length}: ${currentPrompt.substring(0, 50)}...`, 'info');
      
      // Send prompt to active tab
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs.length > 0) {
        await chrome.tabs.sendMessage(tabs[0].id, {
          type: 'SEND_PROMPT',
          prompt: currentPrompt,
          settings: this.settings
        });
      } else {
        throw new Error('Tidak ada tab aktif ditemukan');
      }
      
    } catch (error) {
      await this.handlePromptError(error.message);
    }
  }

  async handlePromptSent() {
    await this.sendLogUpdate(`Prompt ${this.currentIndex + 1} berhasil dikirim`, 'success');
    
    // If auto-download is enabled, wait for image detection
    if (this.settings.autoDownload) {
      await this.sendStatusUpdate('waiting');
      await this.sendLogUpdate('Menunggu gambar hasil...', 'info');
      
      // Set timeout for image detection
      setTimeout(async () => {
        if (this.isRunning) {
          await this.moveToNextPrompt();
        }
      }, 30000); // 30 seconds timeout
    } else {
      await this.moveToNextPrompt();
    }
  }

  async handlePromptError(error) {
    await this.sendStatusUpdate('error');
    await this.sendLogUpdate(`Error mengirim prompt: ${error}`, 'error');
    
    // Wait before retrying or moving to next
    setTimeout(async () => {
      if (this.isRunning) {
        await this.moveToNextPrompt();
      }
    }, 5000);
  }

  async handleImageDetected(imageData) {
    if (!this.settings.autoDownload) return;
    
    await this.sendLogUpdate('Gambar terdeteksi, memulai download...', 'info');
    
    try {
      await this.downloadImage(imageData.url, imageData.filename);
      
      if (this.isRunning) {
        await this.moveToNextPrompt();
      }
      
    } catch (error) {
      await this.sendLogUpdate(`Error download gambar: ${error.message}`, 'error');
      await this.moveToNextPrompt();
    }
  }

  async moveToNextPrompt() {
    this.currentRepeat++;
    
    // Check if we need to repeat current prompt
    if (this.currentRepeat < this.settings.maxRepeats) {
      await this.scheduleNextExecution();
      return;
    }
    
    // Move to next prompt
    this.currentRepeat = 0;
    this.currentIndex++;
    
    // Check if we've finished all prompts
    if (this.currentIndex >= this.prompts.length) {
      if (this.settings.globalRepeat) {
        this.currentIndex = 0;
        await this.sendLogUpdate('Semua prompt selesai, mengulang dari awal...', 'info');
      } else {
        await this.sendStatusUpdate('done');
        await this.sendLogUpdate('Semua prompt selesai!', 'success');
        await this.stopAutomation();
        return;
      }
    }
    
    await this.scheduleNextExecution();
  }

  async scheduleNextExecution() {
    if (!this.isRunning) return;
    
    const interval = this.calculateInterval();
    this.nextExecutionTime = Date.now() + (interval * 1000);
    
    await this.sendStatusUpdate('waiting');
    await this.sendLogUpdate(`Menunggu ${interval} detik untuk prompt berikutnya...`, 'info');
    
    // Set alarm for next execution
    chrome.alarms.create('promptAutomation', { delayInMinutes: interval / 60 });
    
    // Start countdown timer
    this.startCountdownTimer(interval);
    
    await this.saveState();
  }

  calculateInterval() {
    if (this.settings.intervalType === 'fixed') {
      return this.settings.fixedInterval;
    } else {
      const min = this.settings.minInterval;
      const max = this.settings.maxInterval;
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }
  }

  startCountdownTimer(totalSeconds) {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
    
    let timeLeft = totalSeconds;
    
    this.timerInterval = setInterval(async () => {
      timeLeft--;
      await this.sendTimerUpdate(timeLeft);
      
      if (timeLeft <= 0) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
    }, 1000);
  }

  async downloadImage(url, filename) {
    try {
      const downloadId = await chrome.downloads.download({
        url: url,
        filename: filename || `prompt_image_${Date.now()}.png`,
        saveAs: false
      });
      
      await this.sendLogUpdate(`Gambar berhasil diunduh: ${filename}`, 'success');
      return downloadId;
      
    } catch (error) {
      throw new Error(`Gagal mengunduh gambar: ${error.message}`);
    }
  }

  async sendStatusUpdate(status, data = {}) {
    try {
      await chrome.runtime.sendMessage({
        type: 'STATUS_UPDATE',
        status: status,
        data: data
      });
    } catch (error) {
      // Popup might be closed, ignore error
    }
  }

  async sendLogUpdate(message, level = 'info') {
    try {
      await chrome.runtime.sendMessage({
        type: 'LOG_UPDATE',
        message: message,
        level: level
      });
    } catch (error) {
      // Popup might be closed, ignore error
    }
  }

  async sendTimerUpdate(timeLeft) {
    try {
      await chrome.runtime.sendMessage({
        type: 'TIMER_UPDATE',
        timeLeft: timeLeft
      });
    } catch (error) {
      // Popup might be closed, ignore error
    }
  }

  async saveState() {
    await chrome.storage.local.set({
      automationState: {
        isRunning: this.isRunning,
        prompts: this.prompts,
        currentIndex: this.currentIndex,
        settings: this.settings,
        currentRepeat: this.currentRepeat,
        nextExecutionTime: this.nextExecutionTime
      }
    });
  }

  async loadState() {
    try {
      const result = await chrome.storage.local.get(['automationState']);
      if (result.automationState) {
        const state = result.automationState;
        this.isRunning = state.isRunning || false;
        this.prompts = state.prompts || [];
        this.currentIndex = state.currentIndex || 0;
        this.settings = state.settings || {};
        this.currentRepeat = state.currentRepeat || 0;
        this.nextExecutionTime = state.nextExecutionTime;
        
        // Resume automation if it was running
        if (this.isRunning && this.nextExecutionTime) {
          const timeLeft = Math.max(0, Math.floor((this.nextExecutionTime - Date.now()) / 1000));
          if (timeLeft > 0) {
            this.startCountdownTimer(timeLeft);
            chrome.alarms.create('promptAutomation', { delayInMinutes: timeLeft / 60 });
          } else {
            await this.executeNextPrompt();
          }
        }
      }
    } catch (error) {
      console.error('Error loading state:', error);
    }
  }
}

// Initialize automation manager
const automationManager = new AutomationManager();