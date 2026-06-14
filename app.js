// Book Shelf Diary Application Code
// Utilizing HTML5 File System Access API and PapaParse

// Application State
let dirHandle = null;
let coversDirHandle = null;
let books = [];
let coverImageBlob = null; // Store blob of current selected/generated cover
let selectedSearchCoverUrl = null;
const DB_NAME = 'BookShelfDiaryDB';
const STORE_NAME = 'handles';

// DOM Elements
const btnConnectFolder = document.getElementById('btnConnectFolder');
const btnDisconnectFolder = document.getElementById('btnDisconnectFolder');
const folderStatus = document.getElementById('folderStatus');
const connectedFolderName = document.getElementById('connectedFolderName');
const lastSyncTime = document.getElementById('lastSyncTime');
const welcomeScreen = document.getElementById('welcomeScreen');
const dashboardScreen = document.getElementById('dashboardScreen');
const btnStartGuide = document.getElementById('btnStartGuide');

// Stats Elements
const statBookCount = document.getElementById('statBookCount');
const statPageCount = document.getElementById('statPageCount');

// Toolbar Elements
const inputSearch = document.getElementById('inputSearch');
const btnClearSearch = document.getElementById('btnClearSearch');
const selectSort = document.getElementById('selectSort');
const btnAddBook = document.getElementById('btnAddBook');
const bookshelfContainer = document.getElementById('bookshelfContainer');

// Book Form Modal Elements
const bookModal = document.getElementById('bookModal');
const modalTitle = document.getElementById('modalTitle');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnCancelModal = document.getElementById('btnCancelModal');
const btnSubmitBook = document.getElementById('btnSubmitBook');
const bookForm = document.getElementById('bookForm');
const editBookIndex = document.getElementById('editBookIndex');

// Form Inputs
const bookTitleInput = document.getElementById('bookTitleInput');
const bookAuthorInput = document.getElementById('bookAuthorInput');
const bookPagesInput = document.getElementById('bookPagesInput');
const bookReadPeriodInput = document.getElementById('bookReadPeriodInput');
const bookReviewInput = document.getElementById('bookReviewInput');

// Cover Selection Elements
const coverPreview = document.getElementById('coverPreview');
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
const coverSearchQuery = document.getElementById('coverSearchQuery');
const btnSearchCover = document.getElementById('btnSearchCover');
const searchResultList = document.getElementById('searchResultList');
const coverFileInput = document.getElementById('coverFileInput');
const uploadedFileName = document.getElementById('uploadedFileName');

// Canvas Generator Elements
const paletteColors = document.querySelectorAll('.palette-color');
const unsplashKeyword = document.getElementById('unsplashKeyword');
const unsplashAccessKey = document.getElementById('unsplashAccessKey');
const btnGenerateCanvasImage = document.getElementById('btnGenerateCanvasImage');
const btnApplyCanvas = document.getElementById('btnApplyCanvas');
const hiddenCanvas = document.getElementById('hiddenCanvas');

// Detail Modal Elements
const detailModal = document.getElementById('detailModal');
const btnCloseDetailModal = document.getElementById('btnCloseDetailModal');
const detailCoverImage = document.getElementById('detailCoverImage');
const detailTitle = document.getElementById('detailTitle');
const detailAuthor = document.getElementById('detailAuthor');
const detailPages = document.getElementById('detailPages');
const detailReadPeriod = document.getElementById('detailReadPeriod');
const detailReview = document.getElementById('detailReview');
const btnEditBook = document.getElementById('btnEditBook');
const btnDeleteBook = document.getElementById('btnDeleteBook');

let currentCanvasColor = '#e8d7c3';
let currentCanvasBackgroundImage = null;

// ==========================================================================
// IndexedDB for storing Folder Handles (To remember folder connection)
// ==========================================================================
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
}

async function getSavedHandle() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get('folderHandle');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("IndexedDB error:", err);
    return null;
  }
}

async function saveHandle(handle) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(handle, 'folderHandle');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("IndexedDB save error:", err);
  }
}

async function deleteSavedHandle() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete('folderHandle');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("IndexedDB delete error:", err);
  }
}

// Check Folder Permission
async function verifyPermission(fileHandle, readWrite) {
  const options = {};
  if (readWrite) {
    options.mode = 'readwrite';
  }
  if ((await fileHandle.queryPermission(options)) === 'granted') {
    return true;
  }
  if ((await fileHandle.requestPermission(options)) === 'granted') {
    return true;
  }
  return false;
}

// ==========================================================================
// Folder Connection and CSV Sync Logic
// ==========================================================================

// Main function to initialize the folder structure and read books.csv
async function initializeLibrary(handle) {
  try {
    // Request read/write permissions
    if (!await verifyPermission(handle, true)) {
      alert("폴더 쓰기 권한이 취소되었습니다. 다시 진행해주세요.");
      return;
    }

    dirHandle = handle;
    await saveHandle(handle);

    // Get covers folder
    coversDirHandle = await dirHandle.getDirectoryHandle('covers', { create: true });

    // Check/create books.csv
    let csvFile;
    try {
      const csvFileHandle = await dirHandle.getFileHandle('books.csv');
      csvFile = await csvFileHandle.getFile();
    } catch (err) {
      // books.csv not found, create empty one
      const csvFileHandle = await dirHandle.getFileHandle('books.csv', { create: true });
      const writable = await csvFileHandle.createWritable();
      await writable.write("Title,Author,Pages,ReadPeriod,Review,CoverImage\n");
      await writable.close();
      csvFile = await csvFileHandle.getFile();
    }

    // Read books.csv using PapaParse
    const csvText = await csvFile.text();
    const parsed = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: true
    });
    
    books = parsed.data || [];
    
    // UI Updates
    connectedFolderName.textContent = dirHandle.name;
    lastSyncTime.textContent = `동기화 완료: ${new Date().toLocaleTimeString()}`;
    folderStatus.classList.remove('hidden');
    btnConnectFolder.classList.add('hidden');
    
    welcomeScreen.classList.add('hidden');
    dashboardScreen.classList.remove('hidden');
    
    await renderBookshelf();
    updateStats();
    
    lucide.createIcons();
  } catch (err) {
    console.error("Library initialization failed:", err);
    alert(`라이브러리 초기화 실패: ${err.message}`);
    disconnectLibrary();
  }
}

// Trigger directory selector dialogue
async function connectNewFolder() {
  try {
    const handle = await window.showDirectoryPicker();
    await initializeLibrary(handle);
  } catch (err) {
    if (err.name !== 'AbortError') {
      alert(`폴더 선택 실패: ${err.message}`);
    }
  }
}

function disconnectLibrary() {
  dirHandle = null;
  coversDirHandle = null;
  books = [];
  deleteSavedHandle();
  
  folderStatus.classList.add('hidden');
  btnConnectFolder.classList.remove('hidden');
  welcomeScreen.classList.remove('hidden');
  dashboardScreen.classList.add('hidden');
}

// Write the updated books array to books.csv
async function saveBooksToCsv() {
  if (!dirHandle) return;
  try {
    const csvFileHandle = await dirHandle.getFileHandle('books.csv', { create: true });
    const writable = await csvFileHandle.createWritable();
    
    // Filter out potential prototype fields
    const csvData = books.map(b => ({
      Title: b.Title || b.title || '',
      Author: b.Author || b.author || '',
      Pages: b.Pages || b.pages || '',
      ReadPeriod: b.ReadPeriod || b.readPeriod || '',
      Review: b.Review || b.review || '',
      CoverImage: b.CoverImage || b.coverImage || ''
    }));

    const csvString = Papa.unparse(csvData);
    await writable.write(csvString);
    await writable.close();
    
    lastSyncTime.textContent = `동기화 완료: ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    console.error("Failed to save CSV:", err);
    alert(`CSV 파일 저장 실패: ${err.message}`);
  }
}

// Try to auto-connect on load if handle is saved in IndexedDB
async function autoConnect() {
  const savedHandle = await getSavedHandle();
  if (savedHandle) {
    // Show status of restoring connection
    connectedFolderName.textContent = `${savedHandle.name} (연결 대기)`;
    lastSyncTime.textContent = '클릭하여 복원하세요';
    folderStatus.classList.remove('hidden');
    btnConnectFolder.classList.add('hidden');
    
    // Add event listener to complete connection
    const restoreConnection = async () => {
      await initializeLibrary(savedHandle);
      folderStatus.removeEventListener('click', restoreConnection);
    };
    folderStatus.style.cursor = 'pointer';
    folderStatus.addEventListener('click', restoreConnection);
  }
}

// ==========================================================================
// Stats and Bookshelf Render Logic
// ==========================================================================
function updateStats() {
  statBookCount.innerHTML = `${books.length} <span class="unit">권</span>`;
  const totalPages = books.reduce((sum, book) => sum + parseInt(book.Pages || book.pages || 0, 10), 0);
  statPageCount.innerHTML = `${totalPages.toLocaleString()} <span class="unit">쪽</span>`;
}

// Render dynamic bookshelf structure
async function renderBookshelf() {
  bookshelfContainer.innerHTML = '';
  
  const searchQuery = inputSearch.value.toLowerCase().trim();
  let filteredBooks = books.map((b, index) => ({ ...b, originalIndex: index }));
  
  // Apply Search Filter
  if (searchQuery) {
    filteredBooks = filteredBooks.filter(b => {
      const title = (b.Title || b.title || '').toLowerCase();
      const author = (b.Author || b.author || '').toLowerCase();
      const review = (b.Review || b.review || '').toLowerCase();
      return title.includes(searchQuery) || author.includes(searchQuery) || review.includes(searchQuery);
    });
    btnClearSearch.classList.remove('hidden');
  } else {
    btnClearSearch.classList.add('hidden');
  }
  
  // Apply Sorting
  const sortBy = selectSort.value;
  if (sortBy === 'recent') {
    // Assuming CSV order is natural read timeline, we reverse it to show newest reads first
    filteredBooks.reverse();
  } else if (sortBy === 'titleAsc') {
    filteredBooks.sort((a, b) => {
      const tA = (a.Title || a.title || '').toLowerCase();
      const tB = (b.Title || b.title || '').toLowerCase();
      return tA.localeCompare(tB, 'ko');
    });
  } else if (sortBy === 'pageDesc') {
    filteredBooks.sort((a, b) => {
      const pA = parseInt(a.Pages || a.pages || 0, 10);
      const pB = parseInt(b.Pages || b.pages || 0, 10);
      return pB - pA;
    });
  }
  
  if (filteredBooks.length === 0) {
    bookshelfContainer.innerHTML = `
      <div class="bookshelf-empty">
        <i data-lucide="book-x"></i>
        <p>${searchQuery ? '검색 조건과 일치하는 도서가 서재에 없습니다.' : '서재가 비어 있습니다. 첫 번째 책을 추가해 보세요!'}</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }
  
  // Bookshelf Row Layout logic (6 books per shelf max)
  const booksPerShelf = 6;
  const numShelves = Math.ceil(filteredBooks.length / booksPerShelf);
  
  for (let s = 0; s < numShelves; s++) {
    const shelfDiv = document.createElement('div');
    shelfDiv.className = 'shelf';
    
    const shelfBooksDiv = document.createElement('div');
    shelfBooksDiv.className = 'shelf-books';
    
    const shelfStart = s * booksPerShelf;
    const shelfEnd = Math.min(shelfStart + booksPerShelf, filteredBooks.length);
    
    for (let i = shelfStart; i < shelfEnd; i++) {
      const book = filteredBooks[i];
      const bookWrapper = document.createElement('div');
      bookWrapper.className = 'book-wrapper';
      
      const bookItem = document.createElement('div');
      bookItem.className = 'book-item';
      
      // Load and render cover image
      const coverFilename = book.CoverImage || book.coverImage;
      if (coverFilename) {
        try {
          const coverFileHandle = await coversDirHandle.getFileHandle(coverFilename);
          const file = await coverFileHandle.getFile();
          const coverUrl = URL.createObjectURL(file);
          
          const img = document.createElement('img');
          img.src = coverUrl;
          img.className = 'book-cover-img';
          img.alt = book.Title || book.title;
          
          // Revoke object URL when image loads to prevent memory leaks
          img.onload = () => {
            // Wait shortly before revoking to make sure DOM rendering completes
            setTimeout(() => URL.revokeObjectURL(coverUrl), 5000);
          };
          
          bookItem.appendChild(img);
        } catch (err) {
          // Fallback to text overlay if file is missing in covers folder
          console.warn("Cover image not found locally:", coverFilename, err);
          renderTextFallbackCover(bookItem, book);
        }
      } else {
        renderTextFallbackCover(bookItem, book);
      }
      
      bookWrapper.appendChild(bookItem);
      
      // Click details event
      bookWrapper.addEventListener('click', () => openDetailModal(book.originalIndex));
      
      shelfBooksDiv.appendChild(bookWrapper);
    }
    
    const shelfBoard = document.createElement('div');
    shelfBoard.className = 'shelf-board';
    
    shelfDiv.appendChild(shelfBooksDiv);
    shelfDiv.appendChild(shelfBoard);
    bookshelfContainer.appendChild(shelfDiv);
  }
}

function renderTextFallbackCover(parentElement, book) {
  const overlay = document.createElement('div');
  overlay.className = 'book-info-overlay';
  overlay.style.backgroundColor = '#f3ebd4'; // Retro paper color
  
  const title = document.createElement('div');
  title.className = 'book-title-overlay';
  title.textContent = book.Title || book.title || '제목 없음';
  
  const author = document.createElement('div');
  author.className = 'book-author-overlay';
  author.textContent = book.Author || book.author || '저자 미상';
  
  overlay.appendChild(title);
  overlay.appendChild(author);
  parentElement.appendChild(overlay);
}

// ==========================================================================
// Cover Retriever (APIs) & Custom Canvas Generator Logic
// ==========================================================================

// Search covers online using Google Books API & Open Library
async function searchCoverOnline() {
  const query = coverSearchQuery.value.trim() || bookTitleInput.value.trim();
  if (!query) {
    alert("검색할 책 제목이나 키워드를 입력해 주세요.");
    return;
  }
  
  searchResultList.innerHTML = `<div class="search-info-text">책 표지를 찾고 있습니다...</div>`;
  selectedSearchCoverUrl = null;
  
  try {
    // Fetch from Google Books and Open Library in parallel
    const googlePromise = fetch(`https://www.googleapis.com/books/v1/volumes?q=intitle:${encodeURIComponent(query)}&maxResults=5`)
      .then(res => res.json())
      .catch(() => null);
      
    const openLibraryPromise = fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=5`)
      .then(res => res.json())
      .catch(() => null);
      
    const [googleData, olData] = await Promise.all([googlePromise, openLibraryPromise]);
    
    searchResultList.innerHTML = '';
    const results = [];
    
    // Extract Google Books covers
    if (googleData && googleData.items) {
      googleData.items.forEach(item => {
        const volumeInfo = item.volumeInfo;
        if (volumeInfo && volumeInfo.imageLinks) {
          const thumbnail = volumeInfo.imageLinks.thumbnail || volumeInfo.imageLinks.smallThumbnail;
          if (thumbnail) {
            // Replace http with https to prevent mixed content issues
            const secureUrl = thumbnail.replace(/^http:\/\//i, 'https://');
            results.push({
              source: 'Google Books',
              title: volumeInfo.title,
              url: secureUrl
            });
          }
        }
      });
    }
    
    // Extract Open Library covers
    if (olData && olData.docs) {
      olData.docs.forEach(doc => {
        if (doc.cover_i) {
          results.push({
            source: 'Open Library',
            title: doc.title,
            url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
          });
        }
      });
    }
    
    // Filter duplicates and render
    const uniqueResults = [];
    const seenUrls = new Set();
    
    results.forEach(r => {
      if (!seenUrls.has(r.url)) {
        seenUrls.add(r.url);
        uniqueResults.push(r);
      }
    });
    
    if (uniqueResults.length === 0) {
      searchResultList.innerHTML = `<div class="search-info-text">검색된 표지 이미지가 없습니다. 감성 표지 생성을 시도해보세요.</div>`;
      return;
    }
    
    uniqueResults.forEach(item => {
      const coverItem = document.createElement('div');
      coverItem.className = 'search-cover-item';
      coverItem.title = `${item.title} (${item.source})`;
      
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.title;
      img.referrerPolicy = 'no-referrer'; // Avoid issues with some referer checks
      
      coverItem.appendChild(img);
      
      coverItem.addEventListener('click', () => {
        document.querySelectorAll('.search-cover-item').forEach(el => el.classList.remove('selected'));
        coverItem.classList.add('selected');
        selectedSearchCoverUrl = item.url;
        
        // Show in main preview
        updatePreviewWithUrl(item.url);
      });
      
      searchResultList.appendChild(coverItem);
    });
  } catch (err) {
    searchResultList.innerHTML = `<div class="search-info-text">검색에 실패했습니다: ${err.message}</div>`;
  }
}

// Set cover preview using external URL
function updatePreviewWithUrl(url) {
  coverPreview.innerHTML = '';
  const img = document.createElement('img');
  img.src = url;
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  coverPreview.appendChild(img);
  
  // Set blob payload asynchronously (handles CORS check)
  coverImageBlob = null; // Clear old
  fetchBlobFromUrl(url);
}

// Download cover image into a blob safely
async function fetchBlobFromUrl(url) {
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error("CORS limit");
    coverImageBlob = await response.blob();
  } catch (err) {
    console.warn("Direct blob fetch failed, will proxy or fallback to Canvas capture:", err);
    // Draw on hidden canvas if directly fetching blob fails due to CORS,
    // we try to draw the image to canvas and export it.
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    img.onload = () => {
      hiddenCanvas.width = img.naturalWidth || 400;
      hiddenCanvas.height = img.naturalHeight || 600;
      const ctx = hiddenCanvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      hiddenCanvas.toBlob((blob) => {
        coverImageBlob = blob;
      }, 'image/png');
    };
    img.onerror = () => {
      console.error("Failed to compile image via canvas.");
      // We will fallback to Canvas custom cover on save if coverImageBlob is still null
    };
  }
}

// Canvas Painter for Custom Nordic Covers
function generateCustomCanvasCover(backgroundImage = null) {
  const ctx = hiddenCanvas.getContext('2d');
  
  // Dimensions for high quality (standard book ratio 2:3)
  hiddenCanvas.width = 400;
  hiddenCanvas.height = 600;
  
  // 1. Draw Background
  if (backgroundImage) {
    ctx.drawImage(backgroundImage, 0, 0, 400, 600);
    // Overlay pastel hue with low opacity
    ctx.fillStyle = currentCanvasColor + "cc"; // adding hex transparency
    ctx.fillRect(0, 0, 400, 600);
  } else {
    // Pastel Gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, 600);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.1, currentCanvasColor);
    gradient.addColorStop(1, adjustColorBrightness(currentCanvasColor, -10)); // slightly darker base
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 400, 600);
    
    // Nordic abstract geometric design (aesthetic minimal lines/dots)
    ctx.strokeStyle = adjustColorBrightness(currentCanvasColor, -40);
    ctx.lineWidth = 1.5;
    
    // Draw minimalist artistic circles/waves
    ctx.beginPath();
    ctx.arc(200, 420, 70, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.beginPath();
    ctx.arc(200, 420, 45, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff30';
    ctx.fill();
    ctx.stroke();
    
    // Abstract horizon line
    ctx.beginPath();
    ctx.moveTo(80, 420);
    ctx.lineTo(320, 420);
    ctx.stroke();
  }
  
  // 2. Draw border
  ctx.strokeStyle = '#2b302c1a'; // extremely light charcoal border
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 386, 586);
  
  // Inner thin border
  ctx.strokeStyle = '#2b302c0c';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 18, 364, 564);
  
  // 3. Render Title & Author Texts
  const titleText = bookTitleInput.value.trim() || '책 제목';
  const authorText = bookAuthorInput.value.trim() || '저자';
  
  ctx.fillStyle = '#2b302c'; // Soft Charcoal text
  ctx.textAlign = 'center';
  
  // Wrap and draw Title
  ctx.font = '500 24px "Playfair Display", "Noto Sans KR", serif';
  const titleLines = getLines(ctx, titleText, 320);
  let startY = 160;
  
  titleLines.forEach((line, index) => {
    ctx.fillText(line, 200, startY + (index * 35));
  });
  
  // Draw Divider
  const dividerY = startY + (titleLines.length * 35) + 15;
  ctx.strokeStyle = '#2b302c30';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(160, dividerY);
  ctx.lineTo(240, dividerY);
  ctx.stroke();
  
  // Draw Author
  ctx.font = 'italic 15px "Playfair Display", "Noto Sans KR", serif';
  ctx.fillText(authorText, 200, dividerY + 35);
  
  // Draw small elegant reading badge at bottom
  ctx.font = '500 9px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#2b302c70';
  ctx.fillText("READING DIARY", 200, 540);
  
  // Save/export canvas to preview
  const dataUrl = hiddenCanvas.toDataURL('image/png');
  coverPreview.innerHTML = '';
  const img = document.createElement('img');
  img.src = dataUrl;
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  coverPreview.appendChild(img);
  
  // Store blob
  hiddenCanvas.toBlob((blob) => {
    coverImageBlob = blob;
  }, 'image/png');
}

// Fetch a free Unsplash image by keyword to use as custom cover background
async function generateCanvasBackground() {
  const keyword = unsplashKeyword.value.trim() || 'reading';
  btnGenerateCanvasImage.disabled = true;
  btnGenerateCanvasImage.textContent = '불러오는 중...';
  
  try {
    const accessKey = unsplashAccessKey.value.trim();
    let imageUrl = '';
    
    if (accessKey) {
      try {
        const response = await fetch(`https://api.unsplash.com/photos/random?query=${encodeURIComponent(keyword)}&orientation=portrait`, {
          headers: {
            'Authorization': `Client-ID ${accessKey}`
          }
        });
        if (response.ok) {
          const data = await response.json();
          imageUrl = data.urls.regular;
        } else {
          console.warn("Unsplash API returned error, falling back to keyless source URL");
        }
      } catch (err) {
        console.warn("Unsplash API fetch failed, falling back to keyless source URL", err);
      }
    }
    
    // Fallback keyless URL if API fails or no access key
    if (!imageUrl) {
      const randomSeed = Math.floor(Math.random() * 1000);
      imageUrl = `https://images.unsplash.com/featured/400x600/?${encodeURIComponent(keyword)}&sig=${randomSeed}`;
    }
    
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = imageUrl;
    
    img.onload = () => {
      currentCanvasBackgroundImage = img;
      generateCustomCanvasCover(img);
      btnGenerateCanvasImage.disabled = false;
      btnGenerateCanvasImage.textContent = '배경 생성';
    };
    
    img.onerror = () => {
      alert("배경 이미지 가져오기 실패. 기본 단색으로 대체합니다.");
      currentCanvasBackgroundImage = null;
      generateCustomCanvasCover();
      btnGenerateCanvasImage.disabled = false;
      btnGenerateCanvasImage.textContent = '배경 생성';
    };
  } catch (err) {
    console.error("Canvas background failed:", err);
    btnGenerateCanvasImage.disabled = false;
    btnGenerateCanvasImage.textContent = '배경 생성';
  }
}

// Helper to wrap text inside HTML5 Canvas
function getLines(ctx, text, maxWidth) {
  const words = text.split(''); // split by character for Korean compatibility
  const lines = [];
  let currentLine = '';

  for (let n = 0; n < words.length; n++) {
    const testLine = currentLine + words[n];
    const metrics = ctx.measureText(testLine);
    const testWidth = metrics.width;
    
    if (testWidth > maxWidth && n > 0) {
      lines.push(currentLine);
      currentLine = words[n];
    } else {
      currentLine = testLine;
    }
  }
  lines.push(currentLine);
  return lines;
}

// Adjust Hex Color Brightness for gradient depth
function adjustColorBrightness(hex, percent) {
  let R = parseInt(hex.substring(1, 3), 16);
  let G = parseInt(hex.substring(3, 5), 16);
  let B = parseInt(hex.substring(5, 7), 16);

  R = parseInt(R * (100 + percent) / 100);
  G = parseInt(G * (100 + percent) / 100);
  B = parseInt(B * (100 + percent) / 100);

  R = (R < 255) ? R : 255;
  G = (G < 255) ? G : 255;
  B = (B < 255) ? B : 255;

  R = (R > 0) ? R : 0;
  G = (G > 0) ? G : 0;
  B = (B > 0) ? B : 0;

  const rHex = ((R.toString(16).length === 1) ? "0" + R.toString(16) : R.toString(16));
  const gHex = ((G.toString(16).length === 1) ? "0" + G.toString(16) : G.toString(16));
  const bHex = ((B.toString(16).length === 1) ? "0" + B.toString(16) : B.toString(16));

  return "#" + rHex + gHex + bHex;
}

// ==========================================================================
// Modal Operations (Add, Edit, View Detail)
// ==========================================================================
function openAddModal() {
  modalTitle.textContent = "새 책 등록하기";
  editBookIndex.value = "";
  
  // Clear inputs
  bookTitleInput.value = "";
  bookAuthorInput.value = "";
  bookPagesInput.value = "";
  bookReadPeriodInput.value = "";
  bookReviewInput.value = "";
  coverSearchQuery.value = "";
  unsplashKeyword.value = "";
  
  // Reset cover previews
  coverImageBlob = null;
  selectedSearchCoverUrl = null;
  currentCanvasBackgroundImage = null;
  coverPreview.innerHTML = `
    <div class="cover-placeholder">
      <i data-lucide="image" class="placeholder-icon"></i>
      <span>도서명을 입력하고<br>표지를 검색/생성하세요</span>
    </div>
  `;
  searchResultList.innerHTML = `<div class="search-info-text">도서명으로 검색 버튼을 눌러주세요. (Google & Open Library 기반)</div>`;
  uploadedFileName.classList.add('hidden');
  
  // Set default tab
  switchTab('searchTab');
  
  lucide.createIcons();
  bookModal.classList.remove('hidden');
}

async function openEditModal(index) {
  modalTitle.textContent = "도서 기록 수정";
  editBookIndex.value = index;
  
  const book = books[index];
  
  // Fill inputs
  bookTitleInput.value = book.Title || book.title || "";
  bookAuthorInput.value = book.Author || book.author || "";
  bookPagesInput.value = book.Pages || book.pages || "";
  bookReadPeriodInput.value = book.ReadPeriod || book.readPeriod || "";
  bookReviewInput.value = book.Review || book.review || "";
  
  coverSearchQuery.value = book.Title || book.title || "";
  
  // Load current cover into preview
  const coverFilename = book.CoverImage || book.coverImage;
  coverImageBlob = null;
  selectedSearchCoverUrl = null;
  currentCanvasBackgroundImage = null;
  
  if (coverFilename) {
    try {
      const coverFileHandle = await coversDirHandle.getFileHandle(coverFilename);
      const file = await coverFileHandle.getFile();
      coverImageBlob = file; // Carry over existing cover blob
      
      const coverUrl = URL.createObjectURL(file);
      coverPreview.innerHTML = `<img src="${coverUrl}" style="width: 100%; height: 100%; object-fit: cover;">`;
      // Don't revoke URL immediately since we're rendering it to a persistent element
    } catch (err) {
      console.error("Could not load preview cover during edit:", err);
      coverPreview.innerHTML = `
        <div class="cover-placeholder">
          <i data-lucide="image" class="placeholder-icon"></i>
          <span>기존 표지를 찾을 수 없습니다</span>
        </div>
      `;
    }
  } else {
    coverPreview.innerHTML = `
      <div class="cover-placeholder">
        <i data-lucide="image" class="placeholder-icon"></i>
        <span>표지 없음</span>
      </div>
    `;
  }
  
  switchTab('searchTab');
  lucide.createIcons();
  
  // Hide details view modal first
  detailModal.classList.add('hidden');
  bookModal.classList.remove('hidden');
}

async function openDetailModal(index) {
  const book = books[index];
  
  detailTitle.textContent = book.Title || book.title || '제목 없음';
  detailAuthor.textContent = book.Author || book.author || '저자 미상';
  detailPages.textContent = `${(book.Pages || book.pages || 0).toLocaleString()} 쪽`;
  detailReadPeriod.textContent = book.ReadPeriod || book.readPeriod || '기간 미입력';
  detailReview.textContent = book.Review || book.review || '';
  
  // Edit & Delete actions bind index
  btnEditBook.onclick = () => openEditModal(index);
  btnDeleteBook.onclick = () => confirmDeleteBook(index);
  
  // Load Cover
  const coverFilename = book.CoverImage || book.coverImage;
  if (coverFilename) {
    try {
      const coverFileHandle = await coversDirHandle.getFileHandle(coverFilename);
      const file = await coverFileHandle.getFile();
      const coverUrl = URL.createObjectURL(file);
      detailCoverImage.src = coverUrl;
    } catch (err) {
      detailCoverImage.src = ''; // Clear image
      console.error("Could not load detail cover:", err);
    }
  } else {
    detailCoverImage.src = '';
  }
  
  detailModal.classList.remove('hidden');
}

function closeModals() {
  bookModal.classList.add('hidden');
  detailModal.classList.add('hidden');
}

function switchTab(tabId) {
  tabButtons.forEach(btn => {
    if (btn.getAttribute('data-tab') === tabId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  
  tabContents.forEach(content => {
    if (content.id === tabId) {
      content.classList.add('active');
    } else {
      content.classList.remove('active');
    }
  });
  
  // If switched to canvas, paint preview
  if (tabId === 'canvasTab') {
    generateCustomCanvasCover(currentCanvasBackgroundImage);
  }
}

// Upload file change handler
function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  uploadedFileName.innerHTML = `선택된 파일: <span>${file.name}</span>`;
  uploadedFileName.classList.remove('hidden');
  
  coverImageBlob = file;
  
  // Show in preview
  const fileUrl = URL.createObjectURL(file);
  coverPreview.innerHTML = `<img src="${fileUrl}" style="width: 100%; height: 100%; object-fit: cover;">`;
}

// Add or edit submit action
async function submitBookForm() {
  const title = bookTitleInput.value.trim();
  const author = bookAuthorInput.value.trim();
  const pages = bookPagesInput.value.trim();
  const readPeriod = bookReadPeriodInput.value.trim();
  const review = bookReviewInput.value.trim();
  const idx = editBookIndex.value;
  
  if (!title || !author || !pages || !readPeriod || !review) {
    alert("모든 필수 항목(*)을 입력해 주세요.");
    return;
  }
  
  // 1. Setup cover file name
  // Sanitize filename to prevent directory traversal or bad character errors
  const safeTitle = title.replace(/[^a-zA-Z0-9가-힣]/g, '_').substring(0, 30);
  const safeAuthor = author.replace(/[^a-zA-Z0-9가-힣]/g, '_').substring(0, 20);
  const timestamp = Date.now();
  const coverFilename = `${safeTitle}_${safeAuthor}_${timestamp}.png`;
  
  // 2. Resolve cover image blob
  // If user selected canvas but blob is not populated, force render it
  const activeTab = document.querySelector('.tab-btn.active').getAttribute('data-tab');
  if (activeTab === 'canvasTab' || !coverImageBlob) {
    // Generate Canvas cover explicitly on submission if no other image is selected
    generateCustomCanvasCover(currentCanvasBackgroundImage);
    // Wait briefly for canvas blob export to complete
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  
  let savedCoverFilename = '';
  
  // If we have a cover image blob, write it to local covers/ folder
  if (coverImageBlob) {
    try {
      // If we are editing, we can delete the old cover file to avoid junk files accumulating
      if (idx !== "") {
        const oldBook = books[idx];
        const oldCover = oldBook.CoverImage || oldBook.coverImage;
        if (oldCover) {
          try {
            await coversDirHandle.removeEntry(oldCover);
          } catch(e) {
            console.warn("Could not delete old cover:", oldCover, e);
          }
        }
      }
      
      const fileHandle = await coversDirHandle.getFileHandle(coverFilename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(coverImageBlob);
      await writable.close();
      savedCoverFilename = coverFilename;
    } catch (err) {
      console.error("Failed to save cover image:", err);
      alert(`표지 이미지 저장 실패: ${err.message}. 책 정보만 등록됩니다.`);
    }
  } else if (idx !== "") {
    // Preserve old cover if we are editing and cover didn't change
    const oldBook = books[idx];
    savedCoverFilename = oldBook.CoverImage || oldBook.coverImage || '';
  }
  
  // 3. Update State Array
  const bookData = {
    Title: title,
    Author: author,
    Pages: pages,
    ReadPeriod: readPeriod,
    Review: review,
    CoverImage: savedCoverFilename
  };
  
  if (idx === "") {
    // Add new
    books.push(bookData);
  } else {
    // Update existing
    books[idx] = bookData;
  }
  
  // 4. Save to CSV and re-render bookshelf
  await saveBooksToCsv();
  closeModals();
  await renderBookshelf();
  updateStats();
}

async function confirmDeleteBook(index) {
  const book = books[index];
  const confirmMsg = `정말 "${book.Title || book.title}" 책 기록을 삭제하시겠습니까?\n삭제된 기록은 되돌릴 수 없습니다.`;
  
  if (confirm(confirmMsg)) {
    // Remove cover image file
    const coverFilename = book.CoverImage || book.coverImage;
    if (coverFilename) {
      try {
        await coversDirHandle.removeEntry(coverFilename);
      } catch (err) {
        console.warn("Cover image file deletion failed:", coverFilename, err);
      }
    }
    
    // Remove from array
    books.splice(index, 1);
    
    // Save & update
    await saveBooksToCsv();
    closeModals();
    await renderBookshelf();
    updateStats();
  }
}

// ==========================================================================
// Event Listeners Initialization
// ==========================================================================
function setupEventListeners() {
  btnConnectFolder.addEventListener('click', connectNewFolder);
  btnDisconnectFolder.addEventListener('click', disconnectLibrary);
  btnStartGuide.addEventListener('click', connectNewFolder);
  
  // Add Book Triggers
  btnAddBook.addEventListener('click', openAddModal);
  btnCloseModal.addEventListener('click', closeModals);
  btnCancelModal.addEventListener('click', closeModals);
  btnSubmitBook.addEventListener('click', submitBookForm);
  
  // Detail Modal Close
  btnCloseDetailModal.addEventListener('click', closeModals);
  
  // Search & Filter Triggers
  inputSearch.addEventListener('input', renderBookshelf);
  btnClearSearch.addEventListener('click', () => {
    inputSearch.value = '';
    renderBookshelf();
  });
  selectSort.addEventListener('change', renderBookshelf);
  
  // Tab Switch listener
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });
  
  // Cover Actions
  btnSearchCover.addEventListener('click', searchCoverOnline);
  coverSearchQuery.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      searchCoverOnline();
    }
  });
  
  coverFileInput.addEventListener('change', handleFileUpload);
  
  // Canvas Customizer Palette Choices
  paletteColors.forEach(pal => {
    pal.addEventListener('click', () => {
      paletteColors.forEach(p => p.classList.remove('active'));
      pal.classList.add('active');
      currentCanvasColor = pal.getAttribute('data-color');
      generateCustomCanvasCover(currentCanvasBackgroundImage);
    });
  });
  
  btnGenerateCanvasImage.addEventListener('click', generateCanvasBackground);
  btnApplyCanvas.addEventListener('click', () => {
    // Ensure current canvas is painted & saved to preview
    generateCustomCanvasCover(currentCanvasBackgroundImage);
    alert("감성 표지가 서재 등록 양식에 적용되었습니다.");
  });
  
  // Save Unsplash access key to local storage when changed
  unsplashAccessKey.addEventListener('change', () => {
    localStorage.setItem('unsplash_access_key', unsplashAccessKey.value.trim());
  });
  
  // Auto Search cover triggering on title input change
  bookTitleInput.addEventListener('change', () => {
    const titleVal = bookTitleInput.value.trim();
    if (titleVal && !coverSearchQuery.value) {
      coverSearchQuery.value = titleVal;
    }
  });
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  
  // Load Unsplash Access Key from localStorage
  if (unsplashAccessKey) {
    unsplashAccessKey.value = localStorage.getItem('unsplash_access_key') || '';
  }
  
  autoConnect();
  lucide.createIcons();
});
