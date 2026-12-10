import {
  createRoadReport,
  fetchPublicReportActivity,
  subscribeToCitizenReports,
} from '../firebase/reportsService';
import {
  loginCitizenWithFirebase,
  registerCitizenWithFirebase,
  signInCitizenWithGoogle,
  signOutFirebaseSession,
  subscribeCitizenAuth,
} from '../firebase/authService';
import {
  deletePendingUploadedPhoto,
  uploadRoadDamagePhotoDataUrl,
  uploadRoadDamagePhotoFile,
} from '../firebase/storageService';
import type { CreateReportInput, PublicRoadReport } from '../shared/schema';

export {
  deletePendingUploadedPhoto,
  fetchPublicReportActivity,
  loginCitizenWithFirebase as loginResident,
  registerCitizenWithFirebase as registerResident,
  signInCitizenWithGoogle,
  signOutFirebaseSession,
  subscribeCitizenAuth,
  subscribeToCitizenReports,
  uploadRoadDamagePhotoFile,
};
export { formatFirebaseErrorMessage } from '../firebase/formatError';

export async function uploadReportPhoto(
  dataUrl: string
): Promise<{ photoUrl: string }> {
  const photoUrl = await uploadRoadDamagePhotoDataUrl(dataUrl);
  return { photoUrl };
}

export async function createPublicReport(
  input: CreateReportInput
): Promise<{ report: PublicRoadReport; duplicateCount: number }> {
  return createRoadReport(input);
}
