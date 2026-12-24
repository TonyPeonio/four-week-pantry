import { checkLayout } from './layout.mjs';

const phone = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
checkLayout('phone, light', { colorScheme: 'light', ...phone });
checkLayout('phone, dark', { colorScheme: 'dark', ...phone });
