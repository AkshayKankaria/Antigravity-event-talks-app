// BigQuery Release Notes App - Core JS Logic

document.addEventListener('DOMContentLoaded', () => {
    // State variables
    let releaseNotes = [];
    let activeFilter = 'all';
    let searchQuery = '';
    let selectedUpdate = null;

    // DOM Elements
    const btnRefresh = document.getElementById('btn-refresh');
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear');
    const filterButtons = document.querySelectorAll('.filter-btn');
    const feedLoading = document.getElementById('feed-loading');
    const feedError = document.getElementById('feed-error');
    const feedEmpty = document.getElementById('feed-empty');
    const feedTimeline = document.getElementById('feed-timeline');
    const errorMessage = document.getElementById('error-message');
    const btnRetry = document.getElementById('btn-retry');
    const btnClearFilters = document.getElementById('btn-clear-filters');
    const statusIndicator = document.getElementById('status-indicator');
    const statusText = statusIndicator.querySelector('.status-text');

    // Modal DOM Elements
    const tweetModal = document.getElementById('tweet-modal');
    const btnCloseModal = document.getElementById('btn-close-modal');
    const btnCancelTweet = document.getElementById('btn-cancel-tweet');
    const btnSendTweet = document.getElementById('btn-send-tweet');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const charCounter = document.getElementById('char-counter');
    const progressRingCircle = document.getElementById('progress-ring-value');
    const tweetMetadata = document.getElementById('tweet-metadata');
    const tweetPreviewContent = document.getElementById('tweet-preview-content');
    const previewDateBadge = document.getElementById('preview-date-badge');
    const charWarning = document.getElementById('char-warning');

    // Toast Notification
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');

    // Progress Ring Calculations
    const radius = 14;
    const circumference = 2 * Math.PI * radius;
    if (progressRingCircle) {
        progressRingCircle.style.strokeDasharray = `${circumference} ${circumference}`;
        progressRingCircle.style.strokeDashoffset = circumference;
    }

    // ----------------------------------------------------
    // Feed Fetch & Parsing APIs
    // ----------------------------------------------------

    async function fetchFeed(forceRefresh = false) {
        // Toggle loader UI
        btnRefresh.classList.add('refreshing');
        btnRefresh.disabled = true;
        
        statusIndicator.className = 'status-indicator loading';
        statusText.textContent = forceRefresh ? 'Refreshing feed...' : 'Checking updates...';
        
        // If it's a first load or we have no data, show main skeleton loading
        if (releaseNotes.length === 0) {
            feedLoading.style.display = 'block';
            feedTimeline.style.display = 'none';
            feedError.style.display = 'none';
            feedEmpty.style.display = 'none';
        }

        try {
            const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const result = await response.json();
            
            if (result.success) {
                releaseNotes = result.entries;
                
                // Format check time
                const lastUpdatedTime = new Date(result.last_updated * 1000);
                const timeString = lastUpdatedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                
                statusIndicator.className = 'status-indicator';
                statusText.textContent = `Last checked: ${timeString}`;
                
                // Update badge counts
                updateCategoryCounts();
                
                // Apply filters and render
                applyFiltersAndRender();
                
                if (forceRefresh) {
                    showToast('Feed refreshed successfully');
                }
            } else {
                throw new Error(result.error || 'Unknown error occurred');
            }
        } catch (error) {
            console.error('Error fetching release notes:', error);
            
            statusIndicator.className = 'status-indicator error';
            statusText.textContent = 'Failed to sync feed';
            
            if (releaseNotes.length === 0) {
                // Only show big error page if we don't have any cached notes to show
                errorMessage.textContent = `Could not load release notes: ${error.message}`;
                feedLoading.style.display = 'none';
                feedTimeline.style.display = 'none';
                feedError.style.display = 'flex';
                feedEmpty.style.display = 'none';
            } else {
                showToast('Failed to refresh: serving offline data');
            }
        } finally {
            btnRefresh.classList.remove('refreshing');
            btnRefresh.disabled = false;
            feedLoading.style.display = 'none';
        }
    }

    // ----------------------------------------------------
    // Counts and Filtering logic
    // ----------------------------------------------------

    function updateCategoryCounts() {
        let counts = {
            all: 0,
            feature: 0,
            change: 0,
            deprecation: 0,
            notice: 0
        };

        releaseNotes.forEach(entry => {
            entry.updates.forEach(update => {
                counts.all++;
                const type = update.type.toLowerCase();
                if (type.includes('feature')) counts.feature++;
                else if (type.includes('change')) counts.change++;
                else if (type.includes('deprecat')) counts.deprecation++;
                else if (type.includes('notice') || type.includes('announc')) counts.notice++;
            });
        });

        // Update count DOM badges
        filterButtons.forEach(btn => {
            const btnType = btn.dataset.type;
            const badge = btn.querySelector('.badge');
            if (badge) {
                badge.textContent = counts[btnType] !== undefined ? counts[btnType] : 0;
            }
        });
    }

    function applyFiltersAndRender() {
        let matches = [];

        releaseNotes.forEach(entry => {
            const dateStr = entry.date;
            
            // Filter individual updates within this date
            const matchingUpdates = entry.updates.filter(update => {
                const type = update.type.toLowerCase();
                
                // 1. Type Filter
                let matchesType = false;
                if (activeFilter === 'all') {
                    matchesType = true;
                } else if (activeFilter === 'feature' && type.includes('feature')) {
                    matchesType = true;
                } else if (activeFilter === 'change' && type.includes('change')) {
                    matchesType = true;
                } else if (activeFilter === 'deprecation' && type.includes('deprecat')) {
                    matchesType = true;
                } else if (activeFilter === 'notice' && (type.includes('notice') || type.includes('announc'))) {
                    matchesType = true;
                }

                if (!matchesType) return false;

                // 2. Search Query Filter
                if (!searchQuery) return true;

                const q = searchQuery.toLowerCase();
                const textMatch = update.text.toLowerCase().includes(q);
                const typeMatch = update.type.toLowerCase().includes(q);
                const dateMatch = dateStr.toLowerCase().includes(q);

                return textMatch || typeMatch || dateMatch;
            });

            if (matchingUpdates.length > 0) {
                matches.push({
                    date: entry.date,
                    updated: entry.updated,
                    link: entry.link,
                    updates: matchingUpdates
                });
            }
        });

        // Update UI panels based on match results
        if (matches.length === 0) {
            feedTimeline.style.display = 'none';
            feedEmpty.style.display = 'flex';
        } else {
            feedEmpty.style.display = 'none';
            feedTimeline.style.display = 'block';
            renderTimeline(matches);
        }
    }

    // ----------------------------------------------------
    // Rendering Engine
    // ----------------------------------------------------

    function renderTimeline(timelineData) {
        feedTimeline.innerHTML = '';

        timelineData.forEach((group, groupIdx) => {
            const groupEl = document.createElement('div');
            groupEl.className = 'timeline-group';
            groupEl.style.animationDelay = `${groupIdx * 0.05}s`;

            // HTML template for timeline group
            let groupHtml = `
                <div class="timeline-dot"></div>
                <div class="timeline-date-header">
                    <h2>${group.date}</h2>
                    <a href="${group.link}" target="_blank" rel="noopener noreferrer" class="timeline-date-link" title="Open official release notes for this day">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                            <polyline points="15 3 21 3 21 9"></polyline>
                            <line x1="10" y1="14" x2="21" y2="3"></line>
                        </svg>
                    </a>
                </div>
                <div class="timeline-cards-list">
            `;

            group.updates.forEach((update, updateIdx) => {
                const normalizedType = getNormalizedTypeClass(update.type);
                
                groupHtml += `
                    <div class="update-card ${normalizedType}-card" data-date="${group.date}" data-link="${group.link}">
                        <div class="card-header">
                            <span class="badge ${normalizedType} card-type-badge">${update.type}</span>
                        </div>
                        <div class="card-body-html">${update.html}</div>
                        <div class="card-footer">
                            <button class="card-action-btn btn-copy-action" title="Copy update text to clipboard">
                                <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                </svg>
                                <span>Copy Text</span>
                            </button>
                            <button class="card-action-btn btn-tweet-action" title="Select and Tweet this update">
                                <svg class="icon" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                                </svg>
                                <span>Tweet Update</span>
                            </button>
                        </div>
                    </div>
                `;
            });

            groupHtml += `</div>`;
            groupEl.innerHTML = groupHtml;
            feedTimeline.appendChild(groupEl);
        });

        // Attach event listeners to card buttons
        attachCardListeners();
    }

    function getNormalizedTypeClass(typeText) {
        const type = typeText.toLowerCase();
        if (type.includes('feature')) return 'feature';
        if (type.includes('change')) return 'change';
        if (type.includes('deprecat')) return 'deprecation';
        if (type.includes('notice') || type.includes('announc')) return 'notice';
        return 'general';
    }

    function attachCardListeners() {
        // Copy to clipboard
        document.querySelectorAll('.btn-copy-action').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const card = e.target.closest('.update-card');
                const date = card.dataset.date;
                const link = card.dataset.link;
                const type = card.querySelector('.card-type-badge').textContent;
                
                // Get clean plain text from html
                const bodyHtml = card.querySelector('.card-body-html').innerHTML;
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = bodyHtml;
                const plainText = tempDiv.textContent || tempDiv.innerText || "";
                
                const copyText = `BigQuery ${type} (${date}):\n${plainText.trim()}\n\nRead more: ${link}`;
                
                navigator.clipboard.writeText(copyText)
                    .then(() => showToast('Copied to clipboard!'))
                    .catch(err => {
                        console.error('Could not copy text: ', err);
                        showToast('Failed to copy');
                    });
            });
        });

        // Open Tweet composer modal
        document.querySelectorAll('.btn-tweet-action').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const card = e.target.closest('.update-card');
                const date = card.dataset.date;
                const link = card.dataset.link;
                const type = card.querySelector('.card-type-badge').textContent;
                
                // Get clean plain text
                const bodyHtml = card.querySelector('.card-body-html').innerHTML;
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = bodyHtml;
                const plainText = (tempDiv.textContent || tempDiv.innerText || "").trim().replace(/\s+/g, ' ');
                
                selectedUpdate = { date, link, type, text: plainText };
                openTweetComposer();
            });
        });
    }

    // ----------------------------------------------------
    // Tweet Composer & X Integration
    // ----------------------------------------------------

    function openTweetComposer() {
        if (!selectedUpdate) return;

        // Set metadata text
        tweetMetadata.textContent = `Context: ${selectedUpdate.type} (${selectedUpdate.date})`;
        
        // Shorten/format date for preview avatar badge
        const dateParts = selectedUpdate.date.split(',');
        previewDateBadge.textContent = dateParts[0] || selectedUpdate.date;

        // Draft default tweet text
        const defaultTweet = generateDefaultTweet(selectedUpdate);
        tweetTextarea.value = defaultTweet;

        // Sync preview and word counter
        updateTweetLengthUI();

        // Show modal
        tweetModal.classList.add('active');
        tweetTextarea.focus();
        // Place cursor at the end
        tweetTextarea.setSelectionRange(tweetTextarea.value.length, tweetTextarea.value.length);
    }

    function generateDefaultTweet(update) {
        const header = `BigQuery ${update.type} (${update.date}):\n`;
        const footer = `\n\n#BigQuery #GoogleCloud`;
        const link = ` ${update.link}`;
        
        // Characters available for body text: 280 total - header length - footer length - link length - space buffer
        const linkLength = 23; // Twitter t.co wraps all links to 23 chars
        const allowedBodyLength = 280 - header.length - footer.length - linkLength - 4;
        
        let bodyText = update.text;
        if (bodyText.length > allowedBodyLength) {
            bodyText = bodyText.substring(0, allowedBodyLength - 3) + '...';
        }
        
        return `${header}${bodyText}${link}${footer}`;
    }

    function updateTweetLengthUI() {
        const text = tweetTextarea.value;
        const totalLength = calculateXCharacterCount(text);
        const charsRemaining = 280 - totalLength;

        // Update textual counter
        charCounter.textContent = charsRemaining;

        // Color categories
        charCounter.className = 'char-counter';
        if (charsRemaining <= 30 && charsRemaining >= 0) {
            charCounter.classList.add('warning');
        } else if (charsRemaining < 0) {
            charCounter.classList.add('danger');
        }

        // Update circular progress ring
        const percent = Math.min(100, Math.max(0, (totalLength / 280) * 100));
        const offset = circumference - (percent / 100) * circumference;
        
        if (progressRingCircle) {
            progressRingCircle.style.strokeDashoffset = offset;
            
            // Adjust ring color
            if (charsRemaining < 0) {
                progressRingCircle.style.stroke = '#ef4444'; // Red
            } else if (charsRemaining <= 30) {
                progressRingCircle.style.stroke = '#f59e0b'; // Amber
            } else {
                progressRingCircle.style.stroke = '#1d9bf0'; // Default Blue
            }
        }

        // Toggle warnings and active button states
        if (charsRemaining < 0) {
            charWarning.style.display = 'block';
            btnSendTweet.classList.add('disabled');
        } else {
            charWarning.style.display = 'none';
            btnSendTweet.classList.remove('disabled');
        }

        // Render preview with links styled
        renderPreviewHTML(text);
    }

    // Twitter handles URLs uniquely: any URL (http/https) is counted as 23 characters.
    function calculateXCharacterCount(text) {
        const urlRegex = /https?:\/\/[^\s]+/g;
        let plainTextWithoutUrls = text.replace(urlRegex, '');
        const urls = text.match(urlRegex) || [];
        
        // Count plain text length + 23 characters for each URL
        return plainTextWithoutUrls.length + (urls.length * 23);
    }

    function renderPreviewHTML(text) {
        // Escape HTML
        let escaped = text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');

        // Highlight Hashtags
        escaped = escaped.replace(/(#\w+)/g, '<span style="color:#1d9bf0;">$1</span>');
        
        // Highlight URLs
        escaped = escaped.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" onclick="event.preventDefault();">$1</a>');

        tweetPreviewContent.innerHTML = escaped;
    }

    function closeTweetComposer() {
        tweetModal.classList.remove('active');
        selectedUpdate = null;
    }

    function publishTweet() {
        const text = tweetTextarea.value;
        const totalLength = calculateXCharacterCount(text);

        if (totalLength > 280) {
            showToast('Cannot post: Tweet exceeds 280 characters');
            return;
        }

        const xUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(xUrl, '_blank', 'noopener,noreferrer');
        
        closeTweetComposer();
        showToast('Redirected to X Composer');
    }

    // ----------------------------------------------------
    // Event Listeners
    // ----------------------------------------------------

    // Refresh controls
    btnRefresh.addEventListener('click', () => fetchFeed(true));
    btnRetry.addEventListener('click', () => fetchFeed(true));

    // Search Box logic
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchQuery.length > 0) {
            searchClear.style.display = 'block';
        } else {
            searchClear.style.display = 'none';
        }
        applyFiltersAndRender();
    });

    searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClear.style.display = 'none';
        searchInput.focus();
        applyFiltersAndRender();
    });

    // Clear filters empty state helper
    btnClearFilters.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        searchClear.style.display = 'none';
        activeFilter = 'all';
        
        filterButtons.forEach(btn => {
            btn.classList.remove('active');
            if (btn.dataset.type === 'all') {
                btn.classList.add('active');
            }
        });
        
        applyFiltersAndRender();
    });

    // Filtering Tabs
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            filterButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeFilter = btn.dataset.type;
            applyFiltersAndRender();
        });
    });

    // Modal Actions
    btnCloseModal.addEventListener('click', closeTweetComposer);
    btnCancelTweet.addEventListener('click', closeTweetComposer);
    btnSendTweet.addEventListener('click', publishTweet);
    tweetTextarea.addEventListener('input', updateTweetLengthUI);
    
    // Close modal if clicked outside card
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeTweetComposer();
        }
    });

    // Escape key closures
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && tweetModal.classList.contains('active')) {
            closeTweetComposer();
        }
    });

    // Toast show helper
    let toastTimeout;
    function showToast(message) {
        toastMessage.textContent = message;
        toast.style.display = 'flex';
        
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.style.display = 'none';
        }, 3500);
    }

    // ----------------------------------------------------
    // App Initialization
    // ----------------------------------------------------
    fetchFeed(false);
});
