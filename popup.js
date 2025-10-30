// popup.js - Logika utama untuk popup ekstensi

class PromptAutomator {
  constructor() {
    this.prompts = [];
    this.currentIndex = 0;
    this.isRunning = false;
    this.settings = {
      intervalType: 'fixed',
      fixedInterval: 30,
      minInterval: 10,
      maxInterval: 60,
      maxRepeats: 1,
      globalRepeat: true,
      autoDownload: true
    };
    this.logs = [];
    this.timer = null;
    this.nextExecutionTime = null;
    
    this.init();
  }

  init() {
    this.loadSettings();
    this.loadPrompts();
    this.loadLogs();
    this.setupEventListeners();
    this.setupTabs();
    this.updateUI();
    this.setupMessageListener();
  }

  setupEventListeners() {
    // File upload
    document.getElementById('excel-file').addEventListener('change', (e) => {
      this.handleFileUpload(e);
    });

    // Control buttons
    document.getElementById('start-btn').addEventListener('click', () => {
      this.startAutomation();
    });

    document.getElementById('stop-btn').addEventListener('click', () => {
      this.stopAutomation();
    });

    // Settings
    document.getElementById('save-settings').addEventListener('click', () => {
      this.saveSettings();
    });

    // Interval type change
    document.querySelectorAll('input[name="interval-type"]').forEach(radio => {
      radio.addEventListener('change', () => {
        this.toggleIntervalSettings();
      });
    });



    // Clear logs
    document.getElementById('clear-logs').addEventListener('click', () => {
      this.clearLogs();
    });
  }

  setupTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    tabButtons.forEach(button => {
      button.addEventListener('click', () => {
        const targetTab = button.getAttribute('data-tab');
        
        // Remove active class from all tabs and panes
        tabButtons.forEach(btn => btn.classList.remove('active'));
        tabPanes.forEach(pane => pane.classList.remove('active'));
        
        // Add active class to clicked tab and corresponding pane
        button.classList.add('active');
        document.getElementById(`${targetTab}-tab`).classList.add('active');
      });
    });
  }

  setupMessageListener() {
    // Listen for messages from service worker
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'STATUS_UPDATE') {
        this.updateStatus(message.status, message.data);
      } else if (message.type === 'LOG_UPDATE') {
        this.addLog(message.message, message.level);
      } else if (message.type === 'TIMER_UPDATE') {
        this.updateTimer(message.timeLeft);
      }
    });
  }

  async handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
      document.getElementById('file-name').textContent = file.name;
      
      const data = await this.readExcelFile(file);
      this.prompts = this.extractPrompts(data);
      
      await this.savePrompts();
      this.updatePromptList();
      this.updateUI(); // Update button states after loading prompts
      this.addLog(`File Excel berhasil dimuat: ${this.prompts.length} prompt ditemukan`, 'success');
      
    } catch (error) {
      this.addLog(`Error membaca file Excel: ${error.message}`, 'error');
      this.showError(error.message);
    }
  }

  readExcelFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
          resolve(jsonData);
        } catch (error) {
          reject(error);
        }
      };
      
      reader.onerror = () => reject(new Error('Gagal membaca file'));
      reader.readAsArrayBuffer(file);
    });
  }

  extractPrompts(data) {
    if (!data || data.length === 0) return [];
    
    // Check if first row has headers
    const firstRow = data[0];
    let promptColumnIndex = 0;
    
    // Look for "Prompt" column
    if (firstRow && typeof firstRow[0] === 'string') {
      const promptIndex = firstRow.findIndex(cell => 
        cell && cell.toString().toLowerCase().includes('prompt')
      );
      if (promptIndex !== -1) {
        promptColumnIndex = promptIndex;
        data = data.slice(1); // Remove header row
      }
    }
    
    // Extract prompts from the determined column
    return data
      .map(row => row[promptColumnIndex])
      .filter(prompt => prompt && prompt.toString().trim() !== '')
      .map(prompt => prompt.toString().trim());
  }

  updatePromptList() {
    const promptList = document.getElementById('prompt-list');
    const promptCount = document.getElementById('prompt-count');
    
    promptCount.textContent = `(${this.prompts.length})`;
    
    if (this.prompts.length === 0) {
      promptList.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-file-import fa-2x"></i>
          <p>Pilih file Excel untuk memuat daftar prompt</p>
        </div>
      `;
      return;
    }
    
    promptList.innerHTML = this.prompts.map((prompt, index) => `
      <div class="prompt-item">
        <div class="prompt-index">${index + 1}</div>
        <div class="prompt-text" title="${prompt}">${prompt}</div>
      </div>
    `).join('');
  }

  toggleIntervalSettings() {
    const intervalType = document.querySelector('input[name="interval-type"]:checked').value;
    const fixedSetting = document.getElementById('fixed-interval-setting');
    const randomSetting = document.getElementById('random-interval-setting');
    
    if (intervalType === 'fixed') {
      fixedSetting.classList.remove('hidden');
      randomSetting.classList.add('hidden');
    } else {
      fixedSetting.classList.add('hidden');
      randomSetting.classList.remove('hidden');
    }
  }



  async startAutomation() {
    if (this.prompts.length === 0) {
      this.addLog('Tidak ada prompt yang dimuat. Silakan upload file Excel terlebih dahulu.', 'error');
      return;
    }

    this.isRunning = true;
    this.updateUI();
    
    // Send start command to service worker
    await chrome.runtime.sendMessage({
      type: 'START_AUTOMATION',
      prompts: this.prompts,
      settings: this.settings,
      currentIndex: this.currentIndex
    });
    
    this.addLog('Automasi dimulai', 'info');
  }

  async stopAutomation() {
    this.isRunning = false;
    this.updateUI();
    
    // Send stop command to service worker
    await chrome.runtime.sendMessage({
      type: 'STOP_AUTOMATION'
    });
    
    this.addLog('Automasi dihentikan', 'info');
  }

  saveSettings() {
    // Collect all settings from form
    this.settings = {
      intervalType: document.querySelector('input[name="interval-type"]:checked').value,
      fixedInterval: parseInt(document.getElementById('fixed-interval').value),
      minInterval: parseInt(document.getElementById('min-interval').value),
      maxInterval: parseInt(document.getElementById('max-interval').value),
      maxRepeats: parseInt(document.getElementById('max-repeats').value),
      globalRepeat: document.getElementById('global-repeat').checked,
      autoDownload: document.getElementById('auto-download').checked
    };
    
    // Save to storage
    chrome.storage.local.set({ settings: this.settings });
    this.addLog('Pengaturan berhasil disimpan', 'success');
  }

  async loadSettings() {
    const result = await chrome.storage.local.get(['settings']);
    if (result.settings) {
      this.settings = { ...this.settings, ...result.settings };
    }
    this.applySettingsToUI();
  }

  applySettingsToUI() {
    // Apply interval settings
    document.querySelector(`input[name="interval-type"][value="${this.settings.intervalType}"]`).checked = true;
    document.getElementById('fixed-interval').value = this.settings.fixedInterval;
    document.getElementById('min-interval').value = this.settings.minInterval;
    document.getElementById('max-interval').value = this.settings.maxInterval;
    
    // Apply repeat settings
    document.getElementById('max-repeats').value = this.settings.maxRepeats;
    document.getElementById('global-repeat').checked = this.settings.globalRepeat;
    
    // Apply download settings
    document.getElementById('auto-download').checked = this.settings.autoDownload;
    
    // Update UI based on settings
    this.toggleIntervalSettings();
  }

  async savePrompts() {
    await chrome.storage.local.set({ 
      prompts: this.prompts,
      currentIndex: this.currentIndex
    });
  }

  async loadPrompts() {
    const result = await chrome.storage.local.get(['prompts', 'currentIndex']);
    if (result.prompts) {
      this.prompts = result.prompts;
      this.currentIndex = result.currentIndex || 0;
      this.updatePromptList();
      this.updateUI(); // Update button states after loading prompts
    }
  }

  async loadLogs() {
    const result = await chrome.storage.local.get(['logs']);
    if (result.logs) {
      this.logs = result.logs;
      this.updateLogList();
    }
  }

  addLog(message, level = 'info') {
    const timestamp = new Date().toLocaleString('id-ID');
    const logEntry = { timestamp, message, level };
    
    this.logs.unshift(logEntry);
    if (this.logs.length > 100) {
      this.logs = this.logs.slice(0, 100);
    }
    
    chrome.storage.local.set({ logs: this.logs });
    this.updateLogList();
    
    if (level === 'error') {
      this.showError(message);
    }
  }

  updateLogList() {
    const logList = document.getElementById('log-list');
    
    if (this.logs.length === 0) {
      logList.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-clipboard-list fa-2x"></i>
          <p>Belum ada aktivitas tercatat</p>
        </div>
      `;
      return;
    }
    
    logList.innerHTML = this.logs.map(log => `
      <div class="log-item">
        <div class="log-timestamp">${log.timestamp}</div>
        <div class="log-message">${log.message}</div>
      </div>
    `).join('');
  }

  clearLogs() {
    this.logs = [];
    chrome.storage.local.set({ logs: this.logs });
    this.updateLogList();
    this.hideError();
  }

  showError(message) {
    const errorDisplay = document.getElementById('error-display');
    const lastError = document.getElementById('last-error');
    
    lastError.textContent = message;
    errorDisplay.classList.remove('hidden');
  }

  hideError() {
    const errorDisplay = document.getElementById('error-display');
    errorDisplay.classList.add('hidden');
  }

  updateStatus(status, data = {}) {
    const statusBadge = document.getElementById('status-badge');
    statusBadge.className = `status-badge ${status}`;
    statusBadge.textContent = status;
    
    if (data.currentIndex !== undefined) {
      this.currentIndex = data.currentIndex;
    }
    
    if (status === 'idle') {
      this.isRunning = false;
    } else if (status === 'sending' || status === 'waiting') {
      this.isRunning = true;
    }
    
    this.updateUI();
  }

  updateTimer(timeLeft) {
    const timerDisplay = document.getElementById('timer-display');
    if (timeLeft > 0) {
      const minutes = Math.floor(timeLeft / 60);
      const seconds = timeLeft % 60;
      timerDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    } else {
      timerDisplay.textContent = '--:--';
    }
  }

  updateUI() {
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    
    startBtn.disabled = this.isRunning || this.prompts.length === 0;
    stopBtn.disabled = !this.isRunning;
  }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new PromptAutomator();
});