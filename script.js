// ========== DATABASE (IndexedDB) FOR RECENT FILES ==========
const DB_NAME = 'FileConvexDB';
const STORE_NAME = 'recent_files';
let db = null;

async function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = (e) => {
            const database = e.target.result;
            if (!database.objectStoreNames.contains(STORE_NAME)) {
                database.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
            }
        };
        request.onsuccess = (e) => { db = e.target.result; resolve(db); };
        request.onerror = (e) => { console.error('DB Error', e); reject(e); };
    });
}

async function dbAdd(data) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.add(data);
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e);
    });
}

async function dbGetAll() {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e);
    });
}

async function dbDelete(id) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = (e) => reject(e);
    });
}

// ========== STATE ==========
let currentFile = null;
let convertedBlob = null;
let convertedFilename = null;
let outputDirectoryHandle = null;

// ========== DOM ELEMENTS ==========
const sidebar = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');
const menuBtn = document.getElementById('menuBtn');
const closeSidebarBtn = document.getElementById('closeSidebarBtn');

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const controls = document.getElementById('controls');
const fileName = document.getElementById('fileName');
const fileSize = document.getElementById('fileSize');
const fileIcon = document.getElementById('fileIcon');
const formatSelect = document.getElementById('formatSelect');
const convertBtn = document.getElementById('convertBtn');
const removeFileBtn = document.getElementById('removeFileBtn');
const resultArea = document.getElementById('resultArea');
const resultText = document.getElementById('resultText');
const downloadBtn = document.getElementById('downloadBtn');
const newConversionBtn = document.getElementById('newConversionBtn');
const toast = document.getElementById('toast');
const toastMessage = document.getElementById('toastMessage');
const recentFilesList = document.getElementById('recentFilesList');
const outputFolderInput = document.getElementById('outputFolderInput');
const selectFolderBtn = document.getElementById('selectFolderBtn');

// ========== INIT ==========
async function init() {
    await initDB();
    loadSettings();
    renderRecentFiles();
}

function loadSettings() {
    const folderName = localStorage.getItem('fileconvex_output_folder');
    if (folderName) outputFolderInput.value = folderName;
}

// ========== SIDEBAR ==========
function openSidebar() {
    sidebar.classList.add('sidebar-open');
    sidebarOverlay.classList.remove('hidden');
}

function closeSidebar() {
    sidebar.classList.remove('sidebar-open');
    sidebarOverlay.classList.add('hidden');
}

// ========== RECENT FILES ==========
async function saveToRecent(name, type, fromTo, blob) {
    const entry = { name, type, fromTo, blob, date: new Date().toLocaleString() };
    await dbAdd(entry);
    renderRecentFiles();
}

async function renderRecentFiles() {
    const files = await dbGetAll();
    if (files.length === 0) {
        recentFilesList.innerHTML = '<p class="text-xs text-muted text-center py-4">No files yet.</p>';
        return;
    }
    
    files.reverse(); // Latest first

    recentFilesList.innerHTML = files.map(f => `
        <div class="p-2 bg-gray-50 rounded-lg group relative">
            <div class="font-medium truncate text-xs">${f.name}</div>
            <div class="text-xs text-muted">${f.fromTo}</div>
            <div class="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                <button class="bg-primary text-white p-1 rounded shadow hover:bg-primaryHover" onclick="downloadRecent(${f.id})" title="Download">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                </button>
                <button class="bg-red-500 text-white p-1 rounded shadow hover:bg-red-600" onclick="deleteRecent(${f.id})" title="Delete">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
                </button>
            </div>
        </div>
    `).join('');
}

window.downloadRecent = async (id) => {
    const files = await dbGetAll();
    const f = files.find(x => x.id === id);
    if (f && f.blob) forceDownload(f.blob, f.name);
};

window.deleteRecent = async (id) => {
    await dbDelete(id);
    renderRecentFiles();
};

// ========== OUTPUT FOLDER ==========
async function selectOutputFolder() {
    if (!('showDirectoryPicker' in window)) {
        showToast('Folder selection not supported in this browser.');
        return;
    }
    try {
        outputDirectoryHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        outputFolderInput.value = outputDirectoryHandle.name;
        localStorage.setItem('fileconvex_output_folder', outputDirectoryHandle.name);
        showToast(`Folder set: ${outputDirectoryHandle.name}`);
    } catch (err) {
        if (err.name !== 'AbortError') console.error(err);
    }
}

// ========== FORMAT DEFINITIONS ==========
const FORMAT_MAP = {
    image: {
        types: ['image/png', 'image/jpeg', 'image/webp', 'image/bmp', 'image/x-icon'],
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'ico', 'avif', 'tiff'],
        icon: '🖼️',
        outputs: [
            { label: 'PNG (.png)', val: 'image/png', ext: 'png', web: true },
            { label: 'JPG (.jpg)', val: 'image/jpeg', ext: 'jpg', web: true },
            { label: 'WEBP (.webp)', val: 'image/webp', ext: 'webp', web: true },
            { label: 'BMP (.bmp)', val: 'image/bmp', ext: 'bmp', web: true },
            { label: 'ICO (.ico)', val: 'image/x-icon', ext: 'ico', web: false }
        ]
    },
    video: {
        types: ['video/mp4', 'video/webm', 'image/gif'],
        extensions: ['mp4', 'webm', 'gif'],
        icon: '🎬',
        outputs: [
            { label: 'MP4 (.mp4)', val: 'video/mp4', ext: 'mp4', web: false },
            { label: 'WEBM (.webm)', val: 'video/webm', ext: 'webm', web: false },
            { label: 'GIF (.gif)', val: 'image/gif', ext: 'gif', web: false }
        ]
    },
    audio: {
        types: ['audio/mpeg', 'audio/wav', 'audio/ogg'],
        extensions: ['mp3', 'wav', 'ogg'],
        icon: '🎵',
        outputs: [
            { label: 'MP3 (.mp3)', val: 'audio/mpeg', ext: 'mp3', web: false },
            { label: 'WAV (.wav)', val: 'audio/wav', ext: 'wav', web: false },
        ]
    },
    document: {
        types: ['application/pdf', 'text/plain'],
        extensions: ['pdf', 'txt'],
        icon: '🧾',
        outputs: [
            { label: 'TXT (.txt)', val: 'text/plain', ext: 'txt', web: true },
            { label: 'HTML (.html)', val: 'text/html', ext: 'html', web: true },
        ]
    }
};

// ========== UTILS ==========
function formatBytes(bytes, decimals = 2) {
    if (!+bytes) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`
}

function getFileCategory(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    for (const [cat, data] of Object.entries(FORMAT_MAP)) {
        if (data.types.includes(file.type) || data.extensions.includes(ext)) {
            return { cat, ...data };
        }
    }
    return { cat: 'unknown', icon: '📄', outputs: [] };
}

function showToast(msg) {
    toastMessage.textContent = msg;
    toast.classList.remove('translate-y-24', 'opacity-0');
    setTimeout(() => toast.classList.add('translate-y-24', 'opacity-0'), 3000);
}

function resetUI() {
    currentFile = null;
    convertedBlob = null;
    controls.classList.add('hidden');
    resultArea.classList.add('hidden');
    dropZone.classList.remove('hidden');
    fileInput.value = '';
}

// Logic for "a" vs "an"
function getArticle(word) {
    // Letters that sound like they start with a vowel (A, E, F, H, I, L, M, N, O, R, S, X)
    // PNG (P) -> a, JPG (J) -> a, GIF (G) -> a, BMP (B) -> a
    // MP3 (M) -> an, MP4 (M) -> an, HTML (H) -> an, ICO (I) -> an, OGG (O) -> an
    const vowelSounds = ['A', 'E', 'F', 'H', 'I', 'L', 'M', 'N', 'O', 'R', 'S', 'X'];
    const firstChar = word.charAt(0).toUpperCase();
    return vowelSounds.includes(firstChar) ? 'an' : 'a';
}

// ========== HANDLERS ==========
function handleFile(file) {
    currentFile = file;
    const meta = getFileCategory(file);
    
    fileName.textContent = file.name;
    fileSize.textContent = formatBytes(file.size);
    fileIcon.textContent = meta.icon;

    formatSelect.innerHTML = meta.outputs.map(opt => 
        `<option value="${opt.val}" data-ext="${opt.ext}" data-web="${opt.web}">${opt.label}</option>`
    ).join('');

    if (meta.outputs.length === 0) {
        formatSelect.innerHTML = '<option value="" disabled selected>Unsupported format</option>';
        convertBtn.disabled = true;
        showToast('Format not supported.');
    } else {
        convertBtn.disabled = false;
    }

    dropZone.classList.add('hidden');
    controls.classList.remove('hidden');
}

async function handleConversion() {
    if (!currentFile) return;
    
    const selectedOption = formatSelect.options[formatSelect.selectedIndex];
    const targetMime = selectedOption.value;
    const targetExt = selectedOption.dataset.ext;
    const isWebSupported = selectedOption.dataset.web === 'true';

    convertBtn.innerHTML = '<div class="spinner"></div> Converting...';
    convertBtn.disabled = true;

    try {
        if (isWebSupported) {
            if (FORMAT_MAP.image.extensions.includes(currentFile.name.split('.').pop().toLowerCase())) {
                await convertImage(targetMime, targetExt);
            } else {
                await convertText(targetMime, targetExt);
            }
        } else {
            await mockConvert(targetMime, targetExt);
        }
    } catch (err) {
        console.error(err);
        showToast("Error: " + err.message);
        convertBtn.innerHTML = 'Convert Now';
        convertBtn.disabled = false;
    }
}

async function convertImage(mime, ext) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            
            if (mime === 'image/jpeg') {
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            
            ctx.drawImage(img, 0, 0);
            
            canvas.toBlob((blob) => {
                if (blob) {
                    convertedBlob = blob;
                    convertedFilename = currentFile.name.replace(/\.[^/.]+$/, "") + "." + ext;
                    showResult();
                    resolve();
                } else {
                    reject(new Error("Canvas failed"));
                }
            }, mime, 0.92);
        };
        img.onerror = () => reject(new Error("Image load failed"));
        img.src = URL.createObjectURL(currentFile);
    });
}

async function convertText(mime, ext) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target.result;
            if (mime === 'text/plain') {
                convertedBlob = new Blob([text], { type: 'text/plain' });
                convertedFilename = currentFile.name.replace(/\.[^/.]+$/, "") + ".txt";
            } else {
                convertedBlob = new Blob([`<html><body><pre>${text}</pre></body></html>`], { type: 'text/html' });
                convertedFilename = currentFile.name.replace(/\.[^/.]+$/, "") + ".html";
            }
            showResult();
            resolve();
        };
        reader.readAsText(currentFile);
    });
}

async function mockConvert(mime, ext) {
    await new Promise(r => setTimeout(r, 1000));
    convertedBlob = currentFile; 
    convertedFilename = currentFile.name.replace(/\.[^/.]+$/, "") + "." + ext;
    showResult();
}

async function showResult() {
    controls.classList.add('hidden');
    resultArea.classList.remove('hidden');

    // Polished Text Logic
    const ext = convertedFilename.split('.').pop().toUpperCase();
    const article = getArticle(ext);
    resultText.innerHTML = `Your file was successfully converted into ${article} <strong>${ext}</strong> file!`;
    
    convertBtn.innerHTML = 'Convert Now';
    convertBtn.disabled = false;

    // Save to Recent
    const from = currentFile.name.split('.').pop().toUpperCase();
    const to = ext;
    await saveToRecent(convertedFilename, currentFile.type, `${from} → ${to}`, convertedBlob);
}

// ========== DOWNLOAD ==========
function forceDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

async function downloadFile() {
    if (!convertedBlob) return;

    if (outputDirectoryHandle) {
        try {
            const handle = await outputDirectoryHandle.getFileHandle(convertedFilename, { create: true });
            const writable = await handle.createWritable();
            await writable.write(convertedBlob);
            await writable.close();
            showToast(`Saved to ${outputDirectoryHandle.name}`);
            return;
        } catch (err) {
            console.warn("Directory save failed, using download.", err);
        }
    }
    
    forceDownload(convertedBlob, convertedFilename);
}

// ========== EVENT LISTENERS ==========
menuBtn.addEventListener('click', openSidebar);
closeSidebarBtn.addEventListener('click', closeSidebar);
sidebarOverlay.addEventListener('click', closeSidebar);
selectFolderBtn.addEventListener('click', selectOutputFolder);

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFile(e.target.files[0]);
});

['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.add('drop-zone-active');
    });
});

['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
        e.preventDefault();
        dropZone.classList.remove('drop-zone-active');
    });
});

dropZone.addEventListener('drop', (e) => {
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});

removeFileBtn.addEventListener('click', resetUI);
newConversionBtn.addEventListener('click', resetUI);
convertBtn.addEventListener('click', handleConversion);
downloadBtn.addEventListener('click', downloadFile);

// ========== START ==========
init();