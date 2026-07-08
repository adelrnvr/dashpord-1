/**
 * VIZIONSTORE Admin Dashboard - Core Module
 * Single Supabase client, auth, utilities, and API helpers
 */

(function() {
    'use strict';

    // ============================================================
    // CONFIGURATION
    // ============================================================
    const CONFIG = {
        SUPABASE_URL: 'https://yxbmjpxycnacgyzctddc.supabase.co',
        SUPABASE_KEY: 'sb_publishable_qos3trDWRanZ852JTFtwng_fZR-OI03',
        APP_NAME: 'VIZION Admin',
        PER_PAGE: 20,
        TOAST_DURATION: 3000,
    };

    // ============================================================
    // SINGLE SUPABASE CLIENT
    // ============================================================
    const supabase = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true,
        }
    });

    // ============================================================
    // STATE
    // ============================================================
    const AdminState = {
        user: null,
        profile: null,
        isAuthenticated: false,
        isLoading: true,
        currentPage: '',
        sidebarCollapsed: localStorage.getItem('admin_sidebar_collapsed') === 'true',
        theme: localStorage.getItem('admin_theme') || 'light',
        notifications: [],
        unreadCount: 0,
    };

    // ============================================================
    // AUTHENTICATION
    // ============================================================

    async function initAuth() {
        AdminState.isLoading = true;
        try {
            const { data: { session }, error } = await supabase.auth.getSession();

            if (error || !session) {
                AdminState.isAuthenticated = false;
                AdminState.user = null;
                AdminState.profile = null;
                return;
            }

            AdminState.user = session.user;

            // Fetch profile with role
            const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', session.user.id)
                .single();

            if (profileError || !profile) {
                console.error('Profile fetch error:', profileError);
                await supabase.auth.signOut();
                AdminState.isAuthenticated = false;
                AdminState.user = null;
                AdminState.profile = null;
                return;
            }

            // Role-based access control
            const allowedRoles = ['super_admin', 'admin'];
            const hasRole = allowedRoles.includes(profile.role);
            const isActive = profile.is_active !== false;

            if (!hasRole || !isActive) {
                await supabase.auth.signOut();
                AdminState.isAuthenticated = false;
                AdminState.user = null;
                AdminState.profile = null;
                showToast('Access Denied. Admin privileges required.', 'error');
                return;
            }

            AdminState.profile = profile;
            AdminState.isAuthenticated = true;
        } catch (err) {
            console.error('initAuth unexpected error:', err);
            AdminState.isAuthenticated = false;
            AdminState.user = null;
            AdminState.profile = null;
        } finally {
            AdminState.isLoading = false;
        }
    }

    async function login(email, password) {
        try {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });

            if (error) {
                showToast(error.message, 'error');
                return { success: false, error: error.message };
            }

            // Fetch profile to verify role
            const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', data.user.id)
                .single();

            if (profileError || !profile) {
                await supabase.auth.signOut();
                showToast('Profile not found. Access denied.', 'error');
                return { success: false, error: 'Profile not found' };
            }

            const allowedRoles = ['super_admin', 'admin'];
            const hasRole = allowedRoles.includes(profile.role);
            const isActive = profile.is_active !== false;

            if (!hasRole || !isActive) {
                await supabase.auth.signOut();
                showToast('Access Denied. Insufficient permissions.', 'error');
                return { success: false, error: 'Access Denied' };
            }

            showToast('Login successful! Redirecting...', 'success');
            return { success: true };
        } catch (err) {
            console.error('login error:', err);
            showToast('An unexpected error occurred during login', 'error');
            return { success: false, error: err.message };
        }
    }

    async function logout() {
        try {
            await supabase.auth.signOut();
        } catch (e) {
            console.error('logout error:', e);
        }
        AdminState.isAuthenticated = false;
        AdminState.user = null;
        AdminState.profile = null;
        window.location.href = 'login.html';
    }

    function requireAuth() {
        if (AdminState.isLoading) return;

        if (!AdminState.isAuthenticated) {
            const publicPages = ['login.html', 'forgot-password.html'];
            const currentPage = window.location.pathname.split('/').pop();

            if (!publicPages.includes(currentPage)) {
                window.location.href = 'login.html';
            }
            return;
        }

        // Already on login page but authenticated
        const currentPage = window.location.pathname.split('/').pop();
        if (currentPage === 'login.html') {
            window.location.href = 'index.html';
        }
    }

    function isSuperAdmin() {
        return AdminState.profile?.role === 'super_admin';
    }

    // ============================================================
    // NAVIGATION & UI
    // ============================================================

    function renderSidebar() {
        const sidebar = document.getElementById('adminSidebar');
        if (!sidebar) return;

        const menuItems = [
            { icon: 'fa-chart-line', label: 'Dashboard', page: 'index.html' },
            { icon: 'fa-box', label: 'Products', page: 'products.html' },
            { icon: 'fa-tags', label: 'Categories', page: 'categories.html' },
            { icon: 'fa-shopping-cart', label: 'Orders', page: 'orders.html', badge: 'unreadOrders' },
            { icon: 'fa-users', label: 'Customers', page: 'customers.html' },
            { icon: 'fa-ticket-alt', label: 'Coupons', page: 'coupons.html' },
            { icon: 'fa-image', label: 'Banners', page: 'banners.html' },
            { icon: 'fa-bell', label: 'Notifications', page: 'notifications.html', badge: 'unreadNotifications' },
            { icon: 'fa-shield-alt', label: 'Activity Logs', page: 'activity-logs.html', adminOnly: true },
            { icon: 'fa-user-shield', label: 'Admins', page: 'admins.html', adminOnly: true },
            { icon: 'fa-cog', label: 'Settings', page: 'settings.html' },
        ];

        const currentPage = window.location.pathname.split('/').pop() || 'index.html';

        const userName = AdminState.profile?.full_name || AdminState.user?.email || 'Admin';
        const userRole = AdminState.profile?.role || 'admin';
        const avatarUrl = AdminState.profile?.avatar_url;

        let html = `
            <div class="sidebar-header">
                <div class="sidebar-brand">
                    <div class="brand-icon">V</div>
                    <span class="brand-text">VIZION<span class="brand-accent">ADMIN</span></span>
                </div>
                <button class="sidebar-toggle" onclick="AdminUI.toggleSidebar()">
                    <i class="fas fa-bars"></i>
                </button>
            </div>
            <div class="sidebar-user">
                <div class="user-avatar">
                    ${avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="">` : `<i class="fas fa-user"></i>`}
                </div>
                <div class="user-info">
                    <div class="user-name">${escapeHtml(userName)}</div>
                    <div class="user-role">${escapeHtml(userRole.replace('_', ' ').toUpperCase())}</div>
                </div>
            </div>
            <nav class="sidebar-nav">
        `;

        menuItems.forEach(item => {
            if (item.adminOnly && !isSuperAdmin()) return;

            const isActive = currentPage === item.page;
            const activeClass = isActive ? 'active' : '';

            html += `
                <a href="${item.page}" class="sidebar-link ${activeClass}">
                    <i class="fas ${item.icon}"></i>
                    <span>${item.label}</span>
                    ${item.badge ? `<span class="nav-badge" id="${item.badge}"></span>` : ''}
                </a>
            `;
        });

        html += `
            </nav>
            <div class="sidebar-footer">
                <button class="sidebar-logout" onclick="AdminAuth.logout()">
                    <i class="fas fa-sign-out-alt"></i>
                    <span>Logout</span>
                </button>
            </div>
        `;

        sidebar.innerHTML = html;
    }

    function renderTopbar() {
        const topbar = document.getElementById('adminTopbar');
        if (!topbar) return;

        const pageTitle = document.title.replace(' - VIZION Admin', '');

        topbar.innerHTML = `
            <div class="topbar-left">
                <button class="mobile-menu-toggle" onclick="AdminUI.toggleMobileSidebar()">
                    <i class="fas fa-bars"></i>
                </button>
                <h1 class="page-title">${escapeHtml(pageTitle)}</h1>
            </div>
            <div class="topbar-right">
                <div class="topbar-search">
                    <i class="fas fa-search"></i>
                    <input type="text" placeholder="Search..." id="globalSearch" onkeyup="AdminUI.handleGlobalSearch(event)">
                </div>
                <button class="topbar-btn" onclick="AdminUI.toggleTheme()" title="Toggle theme">
                    <i class="fas ${AdminState.theme === 'dark' ? 'fa-sun' : 'fa-moon'}"></i>
                </button>
                <button class="topbar-btn notification-btn" onclick="window.location.href='notifications.html'" title="Notifications">
                    <i class="fas fa-bell"></i>
                    <span class="notification-dot" id="topbarNotificationDot" style="display:none"></span>
                </button>
            </div>
        `;
    }

    function toggleSidebar() {
        AdminState.sidebarCollapsed = !AdminState.sidebarCollapsed;
        localStorage.setItem('admin_sidebar_collapsed', AdminState.sidebarCollapsed);
        document.body.classList.toggle('sidebar-collapsed', AdminState.sidebarCollapsed);
    }

    function toggleMobileSidebar() {
        document.body.classList.toggle('mobile-sidebar-open');
    }

    function toggleTheme() {
        AdminState.theme = AdminState.theme === 'dark' ? 'light' : 'dark';
        localStorage.setItem('admin_theme', AdminState.theme);
        document.body.setAttribute('data-theme', AdminState.theme);
        renderTopbar();
    }

    // ============================================================
    // TOAST NOTIFICATIONS
    // ============================================================

    function showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer') || createToastContainer();

        const toast = document.createElement('div');
        toast.className = `admin-toast toast-${type}`;

        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            warning: 'fa-exclamation-triangle',
            info: 'fa-info-circle'
        };

        toast.innerHTML = `
            <i class="fas ${icons[type] || icons.info}"></i>
            <span>${escapeHtml(message)}</span>
            <button class="toast-close" onclick="this.parentElement.remove()">
                <i class="fas fa-times"></i>
            </button>
        `;

        container.appendChild(toast);

        // Animate in
        requestAnimationFrame(() => {
            toast.classList.add('show');
        });

        // Auto remove
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, CONFIG.TOAST_DURATION);
    }

    function createToastContainer() {
        const container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
        return container;
    }

    // ============================================================
    // LOADING STATES
    // ============================================================

    function showLoading(elementId) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.innerHTML = `
            <div class="loading-state">
                <div class="loading-spinner"></div>
                <p>Loading...</p>
            </div>
        `;
    }

    function showTableLoading(tableId) {
        const tbody = document.querySelector(`#${tableId} tbody`);
        if (!tbody) return;
        const cols = tbody.closest('table').querySelectorAll('thead th').length;
        tbody.innerHTML = `
            <tr>
                <td colspan="${cols}" class="table-loading">
                    <div class="loading-spinner"></div>
                    <p>Loading data...</p>
                </td>
            </tr>
        `;
    }

    function showEmptyState(elementId, message, icon = 'fa-inbox') {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.innerHTML = `
            <div class="empty-state">
                <i class="fas ${icon}"></i>
                <p>${escapeHtml(message)}</p>
            </div>
        `;
    }

    // ============================================================
    // MODAL
    // ============================================================

    function openModal(options) {
        const { title, content, onConfirm, onCancel, confirmText = 'Confirm', cancelText = 'Cancel', confirmClass = 'btn-primary' } = options;

        let modal = document.getElementById('adminModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'adminModal';
            modal.className = 'admin-modal';
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
            <div class="modal-backdrop" onclick="AdminUI.closeModal()"></div>
            <div class="modal-content">
                <div class="modal-header">
                    <h3>${escapeHtml(title)}</h3>
                    <button class="modal-close" onclick="AdminUI.closeModal()">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
                <div class="modal-body">
                    ${content}
                </div>
                <div class="modal-footer">
                    <button class="btn-secondary" onclick="AdminUI.closeModal()">${escapeHtml(cancelText)}</button>
                    <button class="${confirmClass}" id="modalConfirmBtn">${escapeHtml(confirmText)}</button>
                </div>
            </div>
        `;

        modal.classList.add('show');

        if (onConfirm) {
            document.getElementById('modalConfirmBtn').onclick = async () => {
                try {
                    await onConfirm();
                } catch (err) {
                    console.error('Modal onConfirm error:', err);
                    showToast('An error occurred while processing your request', 'error');
                }
                closeModal();
            };
        }
    }

    function closeModal() {
        const modal = document.getElementById('adminModal');
        if (modal) modal.classList.remove('show');
    }

    // ============================================================
    // PAGINATION
    // ============================================================

    function renderPagination(containerId, currentPage, totalPages, totalCount, onPageChange) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (totalPages <= 1) {
            container.innerHTML = `<span class="pagination-info">${totalCount} total</span>`;
            return;
        }

        let html = `<span class="pagination-info">${totalCount} total</span><div class="pagination-buttons">`;

        // Previous
        html += `<button class="page-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="${onPageChange}(${currentPage - 1})">
            <i class="fas fa-chevron-left"></i>
        </button>`;

        // Page numbers
        const startPage = Math.max(1, currentPage - 2);
        const endPage = Math.min(totalPages, currentPage + 2);

        if (startPage > 1) {
            html += `<button class="page-btn" onclick="${onPageChange}(1)">1</button>`;
            if (startPage > 2) html += `<span class="page-ellipsis">...</span>`;
        }

        for (let i = startPage; i <= endPage; i++) {
            const active = i === currentPage ? 'active' : '';
            html += `<button class="page-btn ${active}" onclick="${onPageChange}(${i})">${i}</button>`;
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) html += `<span class="page-ellipsis">...</span>`;
            html += `<button class="page-btn" onclick="${onPageChange}(${totalPages})">${totalPages}</button>`;
        }

        // Next
        html += `<button class="page-btn" ${currentPage === totalPages ? 'disabled' : ''} onclick="${onPageChange}(${currentPage + 1})">
            <i class="fas fa-chevron-right"></i>
        </button></div>`;

        container.innerHTML = html;
    }

    // ============================================================
    // UTILITY FUNCTIONS
    // ============================================================

    function escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function formatCurrency(amount, currency = 'USD') {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: currency
        }).format(amount || 0);
    }

    function formatDate(dateString) {
        if (!dateString) return '-';
        return new Date(dateString).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function formatNumber(num) {
        return new Intl.NumberFormat('en-US').format(num || 0);
    }

    function truncateText(text, maxLength = 50) {
        if (!text) return '';
        return text.length > maxLength ? text.substring(0, maxLength) + '...' : text;
    }

    function generateSlug(text) {
        return text.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    }

    function generateSKU(prefix = 'SKU') {
        const timestamp = Date.now().toString(36).toUpperCase();
        const random = Math.random().toString(36).substring(2, 6).toUpperCase();
        return `${prefix}-${timestamp}-${random}`;
    }

    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }

    function getStatusBadge(status) {
        const classes = {
            active: 'status-success',
            inactive: 'status-danger',
            pending: 'status-warning',
            processing: 'status-info',
            shipped: 'status-info',
            delivered: 'status-success',
            cancelled: 'status-danger',
            refunded: 'status-warning',
            paid: 'status-success',
            unpaid: 'status-danger',
            confirmed: 'status-success',
            draft: 'status-secondary',
            published: 'status-success',
            archived: 'status-secondary',
            low_stock: 'status-warning',
            out_of_stock: 'status-danger',
            in_stock: 'status-success',
        };
        return `<span class="status-badge ${classes[status] || 'status-secondary'}">${escapeHtml(status?.replace(/_/g, ' ').toUpperCase() || 'N/A')}</span>`;
    }

    // ============================================================
    // API HELPERS - PRODUCTS
    // ============================================================

    async function fetchProducts(options = {}) {
        try {
            const { page = 1, perPage = CONFIG.PER_PAGE, search = '', category = '', status = '', sort = 'created_at.desc' } = options;

            let query = supabase.from('products').select('*', { count: 'exact' });

            if (search) {
                query = query.or(`name.ilike.%${search}%,sku.ilike.%${search}%,barcode.ilike.%${search}%`);
            }
            if (category) query = query.eq('category_id', category);
            if (status) query = query.eq('status', status);

            const from = (page - 1) * perPage;
            const to = from + perPage - 1;

            const { data, error, count } = await query.order(sort.split('.')[0], { ascending: sort.endsWith('.asc') }).range(from, to);

            return { data: data || [], error, count: count || 0 };
        } catch (err) {
            console.error('fetchProducts error:', err);
            return { data: [], error: err, count: 0 };
        }
    }

    async function fetchProductById(id) {
        try {
            const { data, error } = await supabase.from('products').select('*').eq('id', id).single();
            return { data, error };
        } catch (err) {
            console.error('fetchProductById error:', err);
            return { data: null, error: err };
        }
    }

    async function createProduct(productData) {
        try {
            const { data, error } = await supabase.from('products').insert([productData]).select().single();
            return { data, error };
        } catch (err) {
            console.error('createProduct error:', err);
            return { data: null, error: err };
        }
    }

    async function updateProduct(id, productData) {
        try {
            const { data, error } = await supabase.from('products').update(productData).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateProduct error:', err);
            return { data: null, error: err };
        }
    }

    async function deleteProduct(id) {
        try {
            const { error } = await supabase.from('products').delete().eq('id', id);
            return { error };
        } catch (err) {
            console.error('deleteProduct error:', err);
            return { error: err };
        }
    }

    async function bulkDeleteProducts(ids) {
        try {
            const { error } = await supabase.from('products').delete().in('id', ids);
            return { error };
        } catch (err) {
            console.error('bulkDeleteProducts error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - CATEGORIES
    // ============================================================

    async function fetchCategories() {
        try {
            const { data, error } = await supabase.from('categories').select('*').order('name');
            return { data: data || [], error };
        } catch (err) {
            console.error('fetchCategories error:', err);
            return { data: [], error: err };
        }
    }

    async function createCategory(categoryData) {
        try {
            const { data, error } = await supabase.from('categories').insert([categoryData]).select().single();
            return { data, error };
        } catch (err) {
            console.error('createCategory error:', err);
            return { data: null, error: err };
        }
    }

    async function updateCategory(id, categoryData) {
        try {
            const { data, error } = await supabase.from('categories').update(categoryData).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateCategory error:', err);
            return { data: null, error: err };
        }
    }

    async function deleteCategory(id) {
        try {
            const { error } = await supabase.from('categories').delete().eq('id', id);
            return { error };
        } catch (err) {
            console.error('deleteCategory error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - ORDERS
    // ============================================================

    async function fetchOrders(options = {}) {
        try {
            const { page = 1, perPage = CONFIG.PER_PAGE, search = '', status = '', paymentStatus = '' } = options;

            let query = supabase.from('orders').select('*', { count: 'exact' });

            if (search) {
                // Search by order number; also try to find matching customers for broader search
                try {
                    const { data: profiles } = await supabase
                        .from('profiles')
                        .select('id')
                        .ilike('full_name', `%${search}%`);

                    const customerIds = profiles?.map(p => p.id) || [];
                    if (customerIds.length > 0) {
                        query = query.or(`order_number.ilike.%${search}%,customer_id.in.(${customerIds.join(',')})`);
                    } else {
                        query = query.ilike('order_number', `%${search}%`);
                    }
                } catch (e) {
                    query = query.ilike('order_number', `%${search}%`);
                }
            }
            if (status) query = query.eq('status', status);
            if (paymentStatus) query = query.eq('payment_status', paymentStatus);

            const from = (page - 1) * perPage;
            const to = from + perPage - 1;

            const { data: ordersData, error: ordersError, count } = await query
                .order('created_at', { ascending: false })
                .range(from, to);

            if (ordersError) {
                return { data: [], error: ordersError, count: 0 };
            }

            // Fetch customer profiles separately to avoid fragile relationship joins
            const customerIds = [...new Set(ordersData.map(o => o.customer_id).filter(Boolean))];
            let profilesMap = {};
            if (customerIds.length > 0) {
                try {
                    const { data: profilesData, error: profilesError } = await supabase
                        .from('profiles')
                        .select('id, full_name, email, phone')
                        .in('id', customerIds);

                    if (!profilesError && profilesData) {
                        profilesMap = Object.fromEntries(profilesData.map(p => [p.id, p]));
                    }
                } catch (e) {
                    console.error('fetchOrders profiles fetch error:', e);
                }
            }

            const data = ordersData.map(order => ({
                ...order,
                profiles: profilesMap[order.customer_id] || null
            }));

            return { data, error: null, count: count || 0 };
        } catch (err) {
            console.error('fetchOrders error:', err);
            return { data: [], error: err, count: 0 };
        }
    }

    async function fetchOrderById(id) {
        try {
            // Fetch order
            const { data: order, error: orderError } = await supabase
                .from('orders')
                .select('*')
                .eq('id', id)
                .single();

            if (orderError || !order) {
                return { data: null, error: orderError || new Error('Order not found') };
            }

            // Fetch customer profile separately
            let profile = null;
            if (order.customer_id) {
                try {
                    const { data: profileData } = await supabase
                        .from('profiles')
                        .select('*')
                        .eq('id', order.customer_id)
                        .single();
                    profile = profileData;
                } catch (e) {
                    console.error('fetchOrderById profile fetch error:', e);
                }
            }

            // Fetch order items with product details
            let items = [];
            try {
                const { data: itemsData } = await supabase
                    .from('order_items')
                    .select('*, products(name, images)')
                    .eq('order_id', id);
                items = itemsData || [];
            } catch (e) {
                console.error('fetchOrderById items fetch error:', e);
                // Fallback without products join
                try {
                    const { data: itemsData } = await supabase
                        .from('order_items')
                        .select('*')
                        .eq('order_id', id);
                    items = (itemsData || []).map(item => ({ ...item, products: null }));
                } catch (e2) {
                    console.error('fetchOrderById items fallback error:', e2);
                }
            }

            return {
                data: {
                    ...order,
                    profiles: profile,
                    order_items: items
                },
                error: null
            };
        } catch (err) {
            console.error('fetchOrderById error:', err);
            return { data: null, error: err };
        }
    }

    async function updateOrderStatus(id, status) {
        try {
            const { data, error } = await supabase.from('orders').update({ status }).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateOrderStatus error:', err);
            return { data: null, error: err };
        }
    }

    async function updatePaymentStatus(id, paymentStatus) {
        try {
            const { data, error } = await supabase.from('orders').update({ payment_status: paymentStatus }).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updatePaymentStatus error:', err);
            return { data: null, error: err };
        }
    }

    // ============================================================
    // API HELPERS - CUSTOMERS
    // ============================================================

    async function fetchCustomers(options = {}) {
        try {
            const { page = 1, perPage = CONFIG.PER_PAGE, search = '' } = options;

            let query = supabase.from('profiles').select('*', { count: 'exact' }).eq('role', 'customer');

            if (search) {
                query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`);
            }

            const from = (page - 1) * perPage;
            const to = from + perPage - 1;

            const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, to);

            return { data: data || [], error, count: count || 0 };
        } catch (err) {
            console.error('fetchCustomers error:', err);
            return { data: [], error: err, count: 0 };
        }
    }

    async function fetchCustomerById(id) {
        try {
            const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', id)
                .single();

            if (profileError || !profile) {
                return { data: null, error: profileError || new Error('Customer not found') };
            }

            // Fetch orders separately by customer_id to avoid fragile nested joins
            let orders = [];
            try {
                const { data: ordersData } = await supabase
                    .from('orders')
                    .select('*')
                    .eq('customer_id', id)
                    .order('created_at', { ascending: false });
                orders = ordersData || [];
            } catch (e) {
                console.error('fetchCustomerById orders fetch error:', e);
            }

            return {
                data: {
                    ...profile,
                    orders: orders
                },
                error: null
            };
        } catch (err) {
            console.error('fetchCustomerById error:', err);
            return { data: null, error: err };
        }
    }

    // ============================================================
    // API HELPERS - COUPONS
    // ============================================================

    async function fetchCoupons() {
        try {
            const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
            return { data: data || [], error };
        } catch (err) {
            console.error('fetchCoupons error:', err);
            return { data: [], error: err };
        }
    }

    async function createCoupon(couponData) {
        try {
            const { data, error } = await supabase.from('coupons').insert([couponData]).select().single();
            return { data, error };
        } catch (err) {
            console.error('createCoupon error:', err);
            return { data: null, error: err };
        }
    }

    async function updateCoupon(id, couponData) {
        try {
            const { data, error } = await supabase.from('coupons').update(couponData).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateCoupon error:', err);
            return { data: null, error: err };
        }
    }

    async function deleteCoupon(id) {
        try {
            const { error } = await supabase.from('coupons').delete().eq('id', id);
            return { error };
        } catch (err) {
            console.error('deleteCoupon error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - BANNERS
    // ============================================================

    async function fetchBanners() {
        try {
            const { data, error } = await supabase.from('banners').select('*').order('sort_order');
            return { data: data || [], error };
        } catch (err) {
            console.error('fetchBanners error:', err);
            return { data: [], error: err };
        }
    }

    async function createBanner(bannerData) {
        try {
            const { data, error } = await supabase.from('banners').insert([bannerData]).select().single();
            return { data, error };
        } catch (err) {
            console.error('createBanner error:', err);
            return { data: null, error: err };
        }
    }

    async function updateBanner(id, bannerData) {
        try {
            const { data, error } = await supabase.from('banners').update(bannerData).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateBanner error:', err);
            return { data: null, error: err };
        }
    }

    async function deleteBanner(id) {
        try {
            const { error } = await supabase.from('banners').delete().eq('id', id);
            return { error };
        } catch (err) {
            console.error('deleteBanner error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - ADMIN USERS
    // ============================================================

    async function fetchAdmins() {
        try {
            const { data, error } = await supabase.from('profiles').select('*').in('role', ['admin', 'super_admin']).order('created_at', { ascending: false });
            return { data: data || [], error };
        } catch (err) {
            console.error('fetchAdmins error:', err);
            return { data: [], error: err };
        }
    }

    async function updateAdminRole(id, role, isActive) {
        try {
            const { data, error } = await supabase.from('profiles').update({ role, is_active: isActive }).eq('id', id).select().single();
            return { data, error };
        } catch (err) {
            console.error('updateAdminRole error:', err);
            return { data: null, error: err };
        }
    }

    // ============================================================
    // API HELPERS - ACTIVITY LOGS
    // ============================================================

    async function fetchActivityLogs(options = {}) {
        try {
            const { page = 1, perPage = 50 } = options;
            const from = (page - 1) * perPage;
            const to = from + perPage - 1;

            const { data: logs, error, count } = await supabase
                .from('activity_logs')
                .select('*', { count: 'exact' })
                .order('created_at', { ascending: false })
                .range(from, to);

            if (error) {
                return { data: [], error, count: 0 };
            }

            // Fetch user profiles separately to avoid fragile relationship joins
            const userIds = [...new Set(logs.map(l => l.user_id).filter(Boolean))];
            let profilesMap = {};
            if (userIds.length > 0) {
                try {
                    const { data: profilesData } = await supabase
                        .from('profiles')
                        .select('id, full_name')
                        .in('id', userIds);

                    if (profilesData) {
                        profilesMap = Object.fromEntries(profilesData.map(p => [p.id, p]));
                    }
                } catch (e) {
                    console.error('fetchActivityLogs profiles fetch error:', e);
                }
            }

            const data = logs.map(log => ({
                ...log,
                profiles: profilesMap[log.user_id] || null
            }));

            return { data, error: null, count: count || 0 };
        } catch (err) {
            console.error('fetchActivityLogs error:', err);
            return { data: [], error: err, count: 0 };
        }
    }

    async function logActivity(action, entityType, entityId, details = {}) {
        try {
            const userId = AdminState.user?.id;
            if (!userId) {
                return { error: new Error('Not authenticated') };
            }

            const { error } = await supabase.from('activity_logs').insert([{
                user_id: userId,
                action,
                entity_type: entityType,
                entity_id: entityId,
                details,
                ip_address: '',
                user_agent: navigator.userAgent
            }]);
            return { error };
        } catch (err) {
            console.error('logActivity error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - NOTIFICATIONS
    // ============================================================

    async function fetchNotifications() {
        try {
            const userId = AdminState.user?.id;
            if (!userId) {
                return { data: [], error: new Error('Not authenticated') };
            }

            const { data, error } = await supabase
                .from('notifications')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            return { data: data || [], error };
        } catch (err) {
            console.error('fetchNotifications error:', err);
            return { data: [], error: err };
        }
    }

    async function markNotificationRead(id) {
        try {
            const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
            return { error };
        } catch (err) {
            console.error('markNotificationRead error:', err);
            return { error: err };
        }
    }

    async function markAllNotificationsRead() {
        try {
            const userId = AdminState.user?.id;
            if (!userId) {
                return { error: new Error('Not authenticated') };
            }

            const { error } = await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('user_id', userId)
                .eq('is_read', false);
            return { error };
        } catch (err) {
            console.error('markAllNotificationsRead error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // API HELPERS - DASHBOARD STATS
    // ============================================================

    async function fetchDashboardStats() {
        const stats = {
            productsCount: 0,
            ordersCount: 0,
            customersCount: 0,
            totalRevenue: 0,
            recentOrders: [],
            recentProducts: [],
            lowStock: [],
            outOfStock: [],
            salesData: []
        };

        try {
            // Products count
            const { count: productsCount } = await supabase.from('products').select('*', { count: 'exact', head: true });
            stats.productsCount = productsCount || 0;
        } catch (e) { console.error('productsCount error:', e); }

        try {
            // Orders count
            const { count: ordersCount } = await supabase.from('orders').select('*', { count: 'exact', head: true });
            stats.ordersCount = ordersCount || 0;
        } catch (e) { console.error('ordersCount error:', e); }

        try {
            // Customers count
            const { count: customersCount } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'customer');
            stats.customersCount = customersCount || 0;
        } catch (e) { console.error('customersCount error:', e); }

        try {
            // Revenue
            const { data: revenueData } = await supabase.from('orders').select('total_amount').eq('payment_status', 'paid');
            stats.totalRevenue = revenueData?.reduce((sum, o) => sum + (o.total_amount || 0), 0) || 0;
        } catch (e) { console.error('revenue error:', e); }

        try {
            // Recent orders
            const { data: recentOrders } = await supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(10);
            stats.recentOrders = recentOrders || [];
        } catch (e) { console.error('recentOrders error:', e); }

        try {
            // Recent products
            const { data: recentProducts } = await supabase.from('products').select('*').order('created_at', { ascending: false }).limit(10);
            stats.recentProducts = recentProducts || [];
        } catch (e) { console.error('recentProducts error:', e); }

        try {
            // Low stock products
            const { data: lowStock } = await supabase.from('products').select('*').lte('stock_quantity', 10).gt('stock_quantity', 0).order('stock_quantity').limit(10);
            stats.lowStock = lowStock || [];
        } catch (e) { console.error('lowStock error:', e); }

        try {
            // Out of stock
            const { data: outOfStock } = await supabase.from('products').select('*').eq('stock_quantity', 0).limit(10);
            stats.outOfStock = outOfStock || [];
        } catch (e) { console.error('outOfStock error:', e); }

        try {
            // Sales by day (last 30 days)
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
            const { data: salesData } = await supabase
                .from('orders')
                .select('created_at, total_amount')
                .eq('payment_status', 'paid')
                .gte('created_at', thirtyDaysAgo.toISOString());
            stats.salesData = salesData || [];
        } catch (e) { console.error('salesData error:', e); }

        return stats;
    }

    // ============================================================
    // STORAGE HELPERS
    // ============================================================

    async function uploadImage(file, bucket = 'product-images', folder = 'products') {
        try {
            const fileExt = file.name.split('.').pop();
            const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`;

            const { data, error } = await supabase.storage.from(bucket).upload(fileName, file, {
                cacheControl: '3600',
                upsert: false
            });

            if (error) return { error };

            const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(data.path);
            return { url: publicUrl, error: null };
        } catch (err) {
            console.error('uploadImage error:', err);
            return { error: err };
        }
    }

    async function deleteImage(path, bucket = 'product-images') {
        try {
            const { error } = await supabase.storage.from(bucket).remove([path]);
            return { error };
        } catch (err) {
            console.error('deleteImage error:', err);
            return { error: err };
        }
    }

    // ============================================================
    // EXPORTS
    // ============================================================

    window.AdminState = AdminState;
    window.AdminAuth = {
        init: initAuth,
        login,
        logout,
        requireAuth,
        isSuperAdmin
    };
    window.AdminUI = {
        renderSidebar,
        renderTopbar,
        toggleSidebar,
        toggleMobileSidebar,
        toggleTheme,
        showToast,
        showLoading,
        showTableLoading,
        showEmptyState,
        openModal,
        closeModal,
        renderPagination
    };
    window.AdminAPI = {
        supabase,
        fetchDashboardStats,
        // Products
        fetchProducts,
        fetchProductById,
        createProduct,
        updateProduct,
        deleteProduct,
        bulkDeleteProducts,
        // Categories
        fetchCategories,
        createCategory,
        updateCategory,
        deleteCategory,
        // Orders
        fetchOrders,
        fetchOrderById,
        updateOrderStatus,
        updatePaymentStatus,
        // Customers
        fetchCustomers,
        fetchCustomerById,
        // Coupons
        fetchCoupons,
        createCoupon,
        updateCoupon,
        deleteCoupon,
        // Banners
        fetchBanners,
        createBanner,
        updateBanner,
        deleteBanner,
        // Admins
        fetchAdmins,
        updateAdminRole,
        // Activity Logs
        fetchActivityLogs,
        logActivity,
        // Notifications
        fetchNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        // Storage
        uploadImage,
        deleteImage
    };
    window.AdminUtils = {
        CONFIG,
        escapeHtml,
        formatCurrency,
        formatDate,
        formatNumber,
        truncateText,
        generateSlug,
        generateSKU,
        debounce,
        getStatusBadge
    };

    // Initialize
    document.addEventListener('DOMContentLoaded', async () => {
        // Apply theme
        document.body.setAttribute('data-theme', AdminState.theme);

        // Apply sidebar state
        if (AdminState.sidebarCollapsed) {
            document.body.classList.add('sidebar-collapsed');
        }

        // Initialize auth
        await initAuth();
        requireAuth();

        // Render UI if authenticated
        if (AdminState.isAuthenticated) {
            renderSidebar();
            renderTopbar();
        }
    });

})();
