// toast.js - 纯原生零依赖 Toast 通知组件 | @version v4.0.0-dev.3
const Toast = {
    show(message, type = 'info', duration = 2600) {
        let container = document.querySelector('.toast-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'toast-container';
            document.body.appendChild(container);
        }

        const iconMap = {
            info: 'fa-circle-info',
            success: 'fa-circle-check',
            warning: 'fa-triangle-exclamation',
            error: 'fa-circle-xmark'
        };
        const safeType = iconMap[type] ? type : 'info';

        const el = document.createElement('div');
        el.className = `u-toast ${safeType}`;
        el.innerHTML = `<i class="fa-solid ${iconMap[safeType]}"></i><span>${message}</span>`;
        container.appendChild(el);

        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(8px)';
            el.style.transition = 'opacity 0.2s, transform 0.2s';
            setTimeout(() => el.remove(), 220);
        }, duration);
    }
};