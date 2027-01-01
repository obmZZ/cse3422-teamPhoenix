/** Public shape of the API's safe delivery-status response. */
export interface DeliveryStatus {
  status: 'queued' | 'sending' | 'retrying' | 'accepted' | 'failed' | 'cancelled';
  attempts: number;
  lastError: 'transient' | 'permanent' | null;
  retryAfterSeconds: number | null;
  updatedAt: string;
}
