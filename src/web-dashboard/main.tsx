import { createRoot } from 'react-dom/client';
import { registerGoogleMapsQuotaListeners } from '../shared-ui/mapsQuota';
import '../index.css';
import WebDashboardApp from './WebDashboardApp';

registerGoogleMapsQuotaListeners();

createRoot(document.getElementById('root')!).render(<WebDashboardApp />);
