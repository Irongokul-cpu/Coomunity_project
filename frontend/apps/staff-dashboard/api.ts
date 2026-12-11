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
} from '../../shared/services/authService';

export {
  deleteRoadReportAsStaff,
  fetchReportDetailsForStaff,
  subscribeToAllRoadReports,
  updateRoadReportAsStaff,
} from '../../shared/services/reportsService';

export { formatFirebaseErrorMessage } from '../../shared/services/formatError';
