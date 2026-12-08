import { defineConfig } from 'wxt';

// Permissions are deliberately minimal (SHOPPIII_SPEC.md §9.4).
// Never add `cookies`, `<all_urls>`, `scripting` or `tabs`.
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Shoppiii – Trợ lý săn mã',
    description:
      'Trợ lý săn mã giảm giá Shopee: đồng hồ giờ server, lịch săn, đếm ngược và tính tổ hợp mã. Bạn luôn là người tự bấm.',
    permissions: ['storage', 'alarms', 'notifications', 'sidePanel'],
    host_permissions: ['*://*.shopee.vn/*', 'https://time.akamai.com/*'],
    action: { default_title: 'Shoppiii' },
  },
});
