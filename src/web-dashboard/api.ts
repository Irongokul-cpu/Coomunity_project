export {
  addAuthorizedStaffEmail,
  fetchAuthorizedStaffList,
  removeAuthorizedStaffMember,
  signInStaffWithEmail,
  signInStaffWithGoogle,
  signOutFirebaseSession,
  subscribeStaffAuth,
  updateAuthorizedStaffStatus,
  BOOTSTRAPPED_ADMIN_EMAIL,
} from '../firebase/authService';

export {
  fetchReportDetailsForStaff,
  subscribeToAllRoadReports,
  updateRoadReportAsStaff,
} from '../firebase/reportsService';

export { formatFirebaseErrorMessage } from '../firebase/formatError';
