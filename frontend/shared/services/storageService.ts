import { auth } from './firebaseConfig';

function extractPhotoIdFromUrl(photoUrl: string): string | null {
  const match = /\/api\/(?:photos|uploads)\/([a-f0-9]{24})$/i.exec(
    photoUrl.trim()
  );
  return match ? match[1] : null;
}

export async function uploadRoadDamagePhotoDataUrl(
  dataUrl: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading a road damage photograph.');
  }

  const idToken = await user.getIdToken();
  const response = await fetch('/api/photos', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ dataUrl }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    photoUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.photoUrl) {
    throw new Error(
      payload.error || 'Unable to upload road damage photograph.'
    );
  }

  return payload.photoUrl;
}

export async function uploadRoadDamagePhotoFile(file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading a road damage photograph.');
  }

  const idToken = await user.getIdToken();
  const formData = new FormData();
  formData.append('photo', file);

  const response = await fetch('/api/photos', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    photoUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.photoUrl) {
    throw new Error(
      payload.error || 'Unable to upload road damage photograph.'
    );
  }

  return payload.photoUrl;
}

export async function deletePendingUploadedPhoto(photoUrl: string): Promise<void> {
  const photoId = extractPhotoIdFromUrl(photoUrl);
  const user = auth.currentUser;
  if (!photoId || !user) return;

  const idToken = await user.getIdToken();
  await fetch(`/api/photos/${photoId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  }).catch(() => undefined);
}
