import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  Image as ImageIcon,
  LocateFixed,
  MapPin,
  RefreshCw,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  INDIAN_CITIES,
  findNearestIndianCity,
} from '../../shared/indiaGeography';
import {
  ISSUE_TYPE_LABELS,
  IssueTypeValues,
  LOCATION_SOURCE_LABELS,
  SEVERITY_META,
  SeverityValues,
  type CreateReportInput,
  type IssueType,
  type LocationSource,
  type PhotoCaptureLocation,
  type PublicRoadReport,
  type ReportLocation,
  type Severity,
} from '../../shared/schema';
import {
  createPublicReport,
  deletePendingUploadedPhoto,
  formatFirebaseErrorMessage,
  uploadRoadDamagePhotoFile,
} from '../api';
import { IndiaInteractiveMap } from '../../shared-ui/IndiaInteractiveMap';
import { SeverityBadge } from '../../shared-ui/CivicBadges';
import { ReportPhoto } from '../../shared-ui/ReportPhoto';

interface NewReportWizardProps {
  reporterId: string;
  reporterName: string;
  authToken: string;
  onCancel: () => void;
  onSubmitted: (report: PublicRoadReport) => void;
}

const DEMO_SAMPLE_PHOTOS = [
  {
    label: 'Sample: Pothole',
    url: '/src/assets/images/road_pothole_bengaluru_1796452625108.jpg',
  },
  {
    label: 'Sample: Waterlogging',
    url: '/src/assets/images/road_waterlogging_mumbai_1796452626233.jpg',
  },
  {
    label: 'Sample: Broken manhole',
    url: '/src/assets/images/road_manhole_delhi_1796452626081.jpg',
  },
];

const MAX_COMMENTS = 300;

export function NewReportWizard({
  reporterId,
  reporterName,
  authToken,
  onCancel,
  onSubmitted,
}: NewReportWizardProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoSourceMode, setPhotoSourceMode] = useState<'camera' | 'gallery' | 'demo_sample' | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string>('');

  // Location state
  const [showLocationExplain, setShowLocationExplain] = useState(true);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable'>('idle');
  const [gpsMessage, setGpsMessage] = useState<string>('');
  const [selectedCityPreset, setSelectedCityPreset] = useState<string>('Bengaluru');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource>('missing');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');

  // External gallery photo capture location handling
  const [galleryLocationConfirmed, setGalleryLocationConfirmed] = useState(false);
  const [galleryLocationChoice, setGalleryLocationChoice] = useState<'current' | 'photo_spot'>('photo_spot');

  // Issue & severity
  const [issueType, setIssueType] = useState<IssueType>('pothole');
  const [severity, setSeverity] = useState<Severity>('high');
  const [comments, setComments] = useState('');

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<{
    report: PublicRoadReport;
    duplicateCount: number;
  } | null>(null);

  const handleFileSelected = async (
    file: File | undefined,
    mode: 'camera' | 'gallery'
  ) => {
    if (!file) return;
    setPhotoError('');
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid JPEG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo is larger than 5 MB. Please choose a smaller photo.');
      return;
    }

    const previousPhotoUrl = photoUrl;
    setUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadRoadDamagePhotoFile(file);
      if (previousPhotoUrl && previousPhotoUrl !== uploadedUrl) {
        void deletePendingUploadedPhoto(previousPhotoUrl);
      }
      setPhotoUrl(uploadedUrl);
      setPhotoSourceMode(mode);
      setGalleryLocationConfirmed(mode === 'camera');
    } catch (err) {
      setPhotoError(
        formatFirebaseErrorMessage(err, 'Upload failed. Please try again.')
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSamplePhotoSelected = async (assetUrl: string) => {
    setPhotoError('');
    const previousPhotoUrl = photoUrl;
    setUploadingPhoto(true);
    try {
      const response = await fetch(assetUrl);
      if (!response.ok) throw new Error('Unable to load sample photo.');
      const blob = await response.blob();
      const sampleFile = new File([blob], 'sample-road.jpg', {
        type: blob.type || 'image/jpeg',
      });
      const uploadedUrl = await uploadRoadDamagePhotoFile(sampleFile);
      if (previousPhotoUrl && previousPhotoUrl !== uploadedUrl) {
        void deletePendingUploadedPhoto(previousPhotoUrl);
      }
      setPhotoUrl(uploadedUrl);
      setPhotoSourceMode('demo_sample');
      setGalleryLocationConfirmed(true);
    } catch (err) {
      setPhotoError(
        formatFirebaseErrorMessage(
          err,
          'Unable to upload road damage photograph.'
        )
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRequestGps = () => {
    setShowLocationExplain(false);
    if (!('geolocation' in navigator)) {
      setGpsStatus('unavailable');
      setGpsMessage(
        'Location services are unavailable on this browser. Please tap the map or enter the road address below.'
      );
      return;
    }

    setGpsStatus('requesting');
    setGpsMessage('Requesting current device GPS coordinates...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const nearest = findNearestIndianCity(lat, lng);
        setLatitude(lat);
        setLongitude(lng);
        setAccuracyMeters(Math.round(pos.coords.accuracy));
        setLocationSource('device_gps');
        setGpsStatus('granted');
        setGpsMessage(
          `GPS acquired (±${Math.round(pos.coords.accuracy)}m). Confirm on the map or add a nearby landmark.`
        );
        if (!city) setCity(nearest.city);
        if (!district) setDistrict(nearest.district);
        if (!stateName) setStateName(nearest.state);
      },
      (err) => {
        setGpsStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable');
        setGpsMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was declined. You can place a pin on the India map or enter the road address manually.'
            : 'Unable to lock GPS signal right now. Please select the spot on the map or enter the street and landmark.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  };

  const handleCityPresetChange = (cityName: string) => {
    setSelectedCityPreset(cityName);
    const preset = INDIAN_CITIES.find((c) => c.city === cityName);
    if (preset) {
      setCity(preset.city);
      setDistrict(preset.district);
      setStateName(preset.state);
      if (latitude === null || longitude === null || locationSource === 'manually_selected') {
        setLatitude(preset.lat);
        setLongitude(preset.lng);
        setAccuracyMeters(null);
        setLocationSource('manually_selected');
      }
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    const nearest = findNearestIndianCity(lat, lng);
    setLatitude(lat);
    setLongitude(lng);
    setAccuracyMeters(null);
    setLocationSource(
      photoSourceMode === 'gallery' && galleryLocationChoice === 'photo_spot'
        ? 'photo_metadata'
        : 'manually_selected'
    );
    if (!city) setCity(nearest.city);
    if (!district) setDistrict(nearest.district);
    if (!stateName) setStateName(nearest.state);
  };

  const hasValidCoords = latitude !== null && longitude !== null;
  const hasAddressOrLandmark = address.trim().length >= 4 || landmark.trim().length >= 3;
  const effectiveSource: LocationSource = hasValidCoords
    ? locationSource === 'missing'
      ? 'manually_selected'
      : locationSource
    : hasAddressOrLandmark
      ? 'address_only'
      : 'missing';

  const requiresExternalPhotoConfirmation =
    photoSourceMode === 'gallery' && !galleryLocationConfirmed;

  const canProceedStep2 =
    (hasValidCoords || hasAddressOrLandmark) && !requiresExternalPhotoConfirmation;

  const buildLocationPayload = (): ReportLocation => {
    const confidence =
      effectiveSource === 'device_gps'
        ? accuracyMeters !== null && accuracyMeters <= 60
          ? 'high'
          : 'medium'
        : effectiveSource === 'manually_selected'
          ? 'high'
          : effectiveSource === 'photo_metadata'
            ? 'medium'
            : 'low';

    return {
      latitude,
      longitude,
      accuracyMeters,
      address: address.trim(),
      landmark: landmark.trim(),
      city: city.trim(),
      district: district.trim(),
      state: stateName.trim(),
      source: effectiveSource,
      confidence,
      locationNote:
        photoSourceMode === 'gallery'
          ? galleryLocationChoice === 'current'
            ? 'Reporter confirmed photo matches current location.'
            : 'Reporter placed pin for earlier photo capture location.'
          : undefined,
    };
  };

  const handleSubmit = async () => {
    setSubmitError('');
    setSubmitting(true);
    try {
      const locationPayload = buildLocationPayload();
      const photoCaptureLocation: PhotoCaptureLocation =
        photoSourceMode === 'gallery' && latitude !== null && longitude !== null
          ? {
              latitude,
              longitude,
              capturedOutsideApp: true,
              confirmedByUser: galleryLocationConfirmed,
              note:
                galleryLocationChoice === 'current'
                  ? 'Confirmed at current device location'
                  : 'Confirmed at photo capture site',
            }
          : null;

      const payload: CreateReportInput = {
        reporterId,
        reporterLabel: reporterName,
        photoUrl,
        photoCaptureLocation,
        issueType,
        severity,
        publicComments: comments.trim(),
        location: locationPayload,
      };

      const res = await createPublicReport(payload);
      setSubmittedResult(res);
      onSubmitted(res.report);
    } catch (err) {
      setSubmitError(
        formatFirebaseErrorMessage(
          err,
          'Could not submit report. Please check your connection and retry.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Road issue reported
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md">
            Your report has been logged for review by the Road Safety Department team. Save your reference number to track updates.
          </p>

          <div className="mt-5 w-full rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Report Reference Number</p>
            <p
              data-testid="submitted-report-id"
              className="mt-1 font-mono text-2xl font-bold text-slate-900 tracking-tight"
            >
              {submittedResult.report.id}
            </p>
            <p className="mt-2 text-xs text-slate-600">
              {ISSUE_TYPE_LABELS[submittedResult.report.issueType]} ·{' '}
              {submittedResult.report.location.city || submittedResult.report.location.address || 'India'}
            </p>
          </div>

          {submittedResult.duplicateCount > 0 && (
            <div className="mt-4 w-full rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs text-amber-900">
              <p className="font-semibold">Nearby similar report detected</p>
              <p className="mt-0.5 text-amber-800">
                {submittedResult.duplicateCount} other report(s) exist within 250m. Your submission was saved separately so engineers can verify the exact hazard.
              </p>
            </div>
          )}

          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[48px] flex-1 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Done &amp; view reports
            </button>
          </div>
        </div>
      </div>
    );
  }

  const steps = [
    { num: 1, label: 'Photo' },
    { num: 2, label: 'Location' },
    { num: 3, label: 'Details' },
    { num: 4, label: 'Review' },
  ];

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      {/* Header & Stepper */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <button
          type="button"
          onClick={() => {
            if (step === 1) {
              if (photoUrl) {
                void deletePendingUploadedPhoto(photoUrl);
              }
              onCancel();
            } else {
              setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
            }
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{step === 1 ? 'Cancel' : 'Back'}</span>
        </button>
        <h2 className="text-base font-bold text-slate-900">New road report</h2>
        <span className="font-mono text-xs font-medium text-slate-500">
          Step {step} / 4
        </span>
      </div>

      {/* Step progress bar */}
      <div className="mt-4 grid grid-cols-4 gap-2" aria-label="Report steps">
        {steps.map((item) => (
          <div key={item.num} className="flex flex-col gap-1">
            <div
              className={`h-1.5 rounded-full transition-colors ${
                step >= item.num ? 'bg-blue-700' : 'bg-slate-200'
              }`}
            />
            <span
              className={`text-[11px] font-medium ${
                step === item.num ? 'text-blue-800' : 'text-slate-500'
              }`}
            >
              {item.num}. {item.label}
            </span>
          </div>
        ))}
      </div>

      {/* STEP 1: PHOTO */}
      {step === 1 && (
        <div className="mt-6 space-y-5">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Add a clear photo of the road issue
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Include the damaged spot and a little bit of surrounding road so repair teams can judge the hazard safely.
            </p>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0], 'camera')}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0], 'gallery')}
          />

          {!photoUrl ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-xl bg-blue-700 px-4 py-3.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Camera className="h-5 w-5" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Take photo with camera'}</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  <ImageIcon className="h-5 w-5 text-slate-600" aria-hidden="true" />
                  <span>Choose from gallery</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-700">
                  Testing on desktop without a camera? Use a sample Indian road photo:
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {DEMO_SAMPLE_PHOTOS.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => handleSamplePhotoSelected(sample.url)}
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50 disabled:opacity-60"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <ReportPhoto
                  src={photoUrl}
                  alt="Preview of reported road damage"
                  className="h-64 w-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-600">
                  {photoSourceMode === 'camera'
                    ? 'Captured directly with camera'
                    : photoSourceMode === 'gallery'
                      ? 'Selected from device gallery — location confirmation required next'
                      : 'Demo sample photo attached'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (photoUrl) {
                        void deletePendingUploadedPhoto(photoUrl);
                      }
                      setPhotoUrl('');
                      setPhotoSourceMode(null);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {photoError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{photoError}</span>
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              disabled={!photoUrl || uploadingPhoto}
              onClick={() => setStep(2)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <span>Continue to location</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: LOCATION */}
      {step === 2 && (
        <div className="mt-6 space-y-5">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Confirm the hazard location
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Accurate road location helps engineering crews find the exact stretch without delays.
            </p>
          </div>

          {showLocationExplain && gpsStatus === 'idle' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex items-start gap-3">
                <Compass className="h-5 w-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Why we ask for location permission
                  </p>
                  <p className="mt-1 text-xs text-slate-700">
                    We use your device GPS only at the time of reporting to place the road issue on the department map. If GPS is off or you are reporting from elsewhere, you can tap the map or type a street and landmark instead.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleRequestGps}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <LocateFixed className="h-4 w-4" aria-hidden="true" />
                      <span>Use current GPS location</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLocationExplain(false)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Set location manually
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {(!showLocationExplain || gpsStatus !== 'idle') && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">GPS Status: </span>
                <span>{gpsMessage || 'Tap the map below or enter an address/landmark.'}</span>
              </div>
              <button
                type="button"
                onClick={handleRequestGps}
                disabled={gpsStatus === 'requesting'}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{gpsStatus === 'requesting' ? 'Locating...' : 'Retry GPS'}</span>
              </button>
            </div>
          )}

          {/* Gallery photo capture location vs device location warning */}
          {photoSourceMode === 'gallery' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
              <p className="text-xs font-bold text-amber-950">
                Gallery photo selected — confirm where the issue is located
              </p>
              <p className="text-xs text-amber-900">
                Photos taken outside the app may not carry accurate live GPS metadata. Confirm whether the map pin / address below reflects the actual road hazard spot.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-800">
                  <input
                    type="radio"
                    name="gallery-loc-choice"
                    checked={galleryLocationChoice === 'photo_spot'}
                    onChange={() => setGalleryLocationChoice('photo_spot')}
                  />
                  <span>Pinned / entered photo site</span>
                </label>
                <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-slate-800">
                  <input
                    type="radio"
                    name="gallery-loc-choice"
                    checked={galleryLocationChoice === 'current'}
                    onChange={() => setGalleryLocationChoice('current')}
                  />
                  <span>Matches my current location</span>
                </label>
              </div>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-amber-950">
                <input
                  type="checkbox"
                  checked={galleryLocationConfirmed}
                  onChange={(e) => setGalleryLocationConfirmed(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400"
                />
                <span>I confirm the selected map pin or address is the exact road issue location</span>
              </label>
            </div>
          )}

          {/* City jump & Interactive Map Pin Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="wizard-city-jump" className="text-xs font-semibold text-slate-700">
                Jump map to Indian city (optional)
              </label>
              <select
                id="wizard-city-jump"
                value={selectedCityPreset}
                onChange={(e) => handleCityPresetChange(e.target.value)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="">Select city...</option>
                {INDIAN_CITIES.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}, {c.state}
                  </option>
                ))}
              </select>
            </div>

            <IndiaInteractiveMap
              reports={[]}
              pickerMode
              pickedCoords={
                latitude !== null && longitude !== null
                  ? { lat: latitude, lng: longitude }
                  : null
              }
              focusCoords={
                latitude !== null && longitude !== null
                  ? { lat: latitude, lng: longitude }
                  : null
              }
              onPickCoords={handleMapPick}
              heightClass="h-[260px]"
            />
          </div>

          {/* Address & Landmark Inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="report-address" className="block text-xs font-semibold text-slate-700">
                Road / Street Name {hasValidCoords ? '(Optional)' : '(Required if no GPS pin)'}
              </label>
              <input
                id="report-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., 100 Feet Road, Indiranagar"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="report-landmark" className="block text-xs font-semibold text-slate-700">
                Nearby Landmark
              </label>
              <input
                id="report-landmark"
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="e.g., Opposite Metro Pillar 42"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="report-city" className="block text-xs font-semibold text-slate-700">
                City / Town
              </label>
              <input
                id="report-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Bengaluru"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="report-district" className="block text-xs font-semibold text-slate-700">
                District
              </label>
              <input
                id="report-district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g., Bengaluru Urban"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="report-state" className="block text-xs font-semibold text-slate-700">
                State / UT
              </label>
              <input
                id="report-state"
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="e.g., Karnataka"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Location Preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">Location preview</span>
              <span className="text-slate-600">{LOCATION_SOURCE_LABELS[effectiveSource]}</span>
            </div>
            <p className="mt-1 font-mono text-slate-700">
              {hasValidCoords
                ? `${latitude?.toFixed(5)}° N, ${longitude?.toFixed(5)}° E${accuracyMeters ? ` (±${accuracyMeters}m)` : ''}`
                : 'No map coordinates selected — address/landmark will be used'}
            </p>
            {(address || landmark || city) && (
              <p className="mt-1 text-slate-600">
                {[address, landmark, city, stateName].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!canProceedStep2}
            onClick={() => setStep(3)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <span>Continue to issue details</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* STEP 3: ISSUE TYPE, SEVERITY & COMMENTS */}
      {step === 3 && (
        <div className="mt-6 space-y-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              What kind of road problem is it?
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {IssueTypeValues.map((type) => {
                const selected = issueType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setIssueType(type)}
                    className={`flex min-h-[48px] items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                      selected
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span>{ISSUE_TYPE_LABELS[type]}</span>
                    {selected && <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900">
              How severe is the hazard?
            </h3>
            <div className="mt-2.5 space-y-2">
              {SeverityValues.map((sev) => {
                const selected = severity === sev;
                const meta = SEVERITY_META[sev];
                return (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverity(sev)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-blue-700 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="pt-0.5">
                      <SeverityBadge severity={sev} compact />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-slate-900">{meta.label}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{meta.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="public-comments" className="text-sm font-bold text-slate-900">
                Additional comments (optional)
              </label>
              <span className="font-mono text-xs text-slate-500">
                {comments.length} / {MAX_COMMENTS}
              </span>
            </div>
            <textarea
              id="public-comments"
              rows={3}
              maxLength={MAX_COMMENTS}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Mention lane side, water depth, school/hospital nearby, or traffic risk..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setStep(4)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <span>Review report</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* STEP 4: REVIEW & SUBMIT */}
      {step === 4 && (
        <div className="mt-6 space-y-5">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Review before submitting
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Please double-check the photo, location, issue type, and severity.
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <ReportPhoto
              src={photoUrl}
              alt="Road issue review photo"
              className="h-52 w-full object-cover"
            />
            <div className="divide-y divide-slate-200 bg-white p-4 text-sm">
              <div className="flex items-center justify-between gap-2 pb-3">
                <div>
                  <p className="text-xs text-slate-500">Issue type</p>
                  <p className="font-semibold text-slate-900">{ISSUE_TYPE_LABELS[issueType]}</p>
                </div>
                <SeverityBadge severity={severity} />
              </div>

              <div className="py-3">
                <p className="text-xs text-slate-500 flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Location ({LOCATION_SOURCE_LABELS[effectiveSource]})</span>
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {[address, landmark, city, district, stateName].filter(Boolean).join(', ') ||
                    'Pinned on map'}
                </p>
                {hasValidCoords && (
                  <p className="mt-0.5 font-mono text-xs text-slate-600">
                    {latitude?.toFixed(5)}° N, {longitude?.toFixed(5)}° E
                  </p>
                )}
              </div>

              <div className="pt-3">
                <p className="text-xs text-slate-500">Comments</p>
                <p className="mt-1 text-slate-800">
                  {comments.trim() || 'No additional comments provided.'}
                </p>
              </div>
            </div>
          </div>

          {submitError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <span>{submitting ? 'Submitting report...' : 'Submit road report'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
