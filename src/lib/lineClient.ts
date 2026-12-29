import { auth } from './firebase';
import type {
  EligibilitySourcePreference,
  EligibilityVerificationResult,
  HosxpGatewayResponse,
  HosxpSyncAction,
  PtTypeCode,
} from '../types/dental';

export interface LineDispatchResult {
  delivered: boolean;
  deliveryMode: 'line_api' | 'preview_simulation';
  status: 'sent' | 'failed' | 'simulated';
  reason?: string;
  error?: string;
  flexPayload?: {
    type: string;
    altText: string;
    contents: Record<string, unknown>;
  };
}

export interface IntegrationServerStatus {
  lineMessagingConfigured: boolean;
  lineWebhookConfigured: boolean;
  hosxpGatewayConfigured: boolean;
  nhsoGatewayConfigured: boolean;
  lineOaBasicId: string;
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const token = await auth.currentUser?.getIdToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchServerIntegrationStatus(): Promise<IntegrationServerStatus | null> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/integrations/status', { headers });
    if (!res.ok) return null;
    return (await res.json()) as IntegrationServerStatus;
  } catch {
    return null;
  }
}

export async function sendLineNotificationApi(payload: {
  hn: string;
  recipientName: string;
  type: 'appointment_confirm' | 'queue_reminder' | 'queue_calling' | 'custom';
  queueNumber?: string;
  roomNumber?: string;
  appointmentDate?: string;
  timeSlot?: string;
  serviceType?: string;
  lineUserId?: string;
  customMessage?: string;
}): Promise<LineDispatchResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/line/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as LineDispatchResult;
  return data;
}

export async function triggerHosxpGatewaySync(
  action: HosxpSyncAction = 'sync',
  payload?: unknown,
  hn?: string
): Promise<HosxpGatewayResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/hosxp/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, payload, hn }),
  });
  return res.json() as Promise<HosxpGatewayResponse>;
}

export async function verifyHealthcareEligibilityApi(payload: {
  cid?: string;
  hn?: string;
  preferredSource: EligibilitySourcePreference;
  schemeHint?: PtTypeCode;
}): Promise<EligibilityVerificationResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/eligibility/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as EligibilityVerificationResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `ไม่สามารถตรวจสอบสิทธิ์ได้ (HTTP ${res.status})`);
  }
  return data;
}
