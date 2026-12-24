import { auth } from './firebase';

export interface HarakaPayChargeParams {
  amount: number;
  currency: string;
  phoneNumber: string;
  email: string;
  referenceId?: string;
  description: string;
}

export interface HarakaPayChargeResult {
  success: boolean;
  configured?: boolean;
  mode?: 'live';
  txId?: string;
  orderId?: string;
  amountTzs?: number;
  netAmountTzs?: number;
  feeTzs?: number;
  status?: 'pending_pin' | 'succeeded' | 'failed';
  transactionRef: string;
  message: string;
  provider: 'harakapay';
}

export interface HarakaPayStatusResult {
  success: boolean;
  orderId: string;
  status?: 'pending_pin' | 'succeeded' | 'failed';
  rawStatus?: string;
  amount?: number;
  netAmount?: number;
  feeAmount?: number;
  createdAt?: string;
  completedAt?: string;
  error?: string;
}

export async function processHarakaPayPayment(
  params: HarakaPayChargeParams
): Promise<HarakaPayChargeResult> {
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  if (!token) {
    return {
      success: false,
      configured: false,
      transactionRef: '',
      message: 'Tafadhali ingia kwenye akaunti yako kwanza kabla ya kufanya malipo.',
      provider: 'harakapay',
    };
  }

  try {
    const response = await fetch('/api/payments/harakapay/charge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });

    const data = await response.json().catch(() => ({} as Record<string, unknown>));

    if (!response.ok || data.success === false) {
      return {
        success: false,
        configured: data.configured !== false,
        txId: typeof data.txId === 'string' ? data.txId : undefined,
        status: 'failed',
        transactionRef: typeof data.transactionRef === 'string' ? data.transactionRef : '',
        message:
          (typeof data.error === 'string' && data.error) ||
          (typeof data.message === 'string' && data.message) ||
          `HarakaPay API returned status ${response.status}`,
        provider: 'harakapay',
      };
    }

    const orderId = String(data.orderId || data.transactionRef || params.referenceId || '');
    return {
      success: true,
      configured: true,
      mode: 'live',
      txId: typeof data.txId === 'string' ? data.txId : undefined,
      orderId,
      amountTzs: typeof data.amountTzs === 'number' ? data.amountTzs : undefined,
      netAmountTzs: typeof data.netAmountTzs === 'number' ? data.netAmountTzs : undefined,
      feeTzs: typeof data.feeTzs === 'number' ? data.feeTzs : undefined,
      status:
        data.status === 'succeeded' || data.status === 'pending_pin' || data.status === 'failed'
          ? data.status
          : 'pending_pin',
      transactionRef: orderId,
      message: String(
        data.message || 'Ombi la USSD push limetumwa kwenye simu yako. Ingiza PIN kukamilisha malipo.'
      ),
      provider: 'harakapay',
    };
  } catch (err) {
    return {
      success: false,
      transactionRef: '',
      message:
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuwasiliana na server ya HarakaPay. Jaribu tena.',
      provider: 'harakapay',
    };
  }
}

export async function checkHarakaPayStatus(orderId: string): Promise<HarakaPayStatusResult> {
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  if (!token) {
    return { success: false, orderId, error: 'Tafadhali ingia kwenye akaunti yako kwanza.' };
  }
  try {
    const response = await fetch(`/api/payments/harakapay/status/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json().catch(() => ({} as Record<string, unknown>));
    if (!response.ok || data.success === false) {
      return {
        success: false,
        orderId,
        error: typeof data.error === 'string' ? data.error : `HTTP ${response.status}`,
      };
    }
    return {
      success: true,
      orderId: String(data.orderId || orderId),
      status:
        data.status === 'succeeded' || data.status === 'failed' || data.status === 'pending_pin'
          ? data.status
          : 'pending_pin',
      rawStatus: typeof data.rawStatus === 'string' ? data.rawStatus : undefined,
      amount: typeof data.amount === 'number' ? data.amount : undefined,
      netAmount: typeof data.netAmount === 'number' ? data.netAmount : undefined,
      feeAmount: typeof data.feeAmount === 'number' ? data.feeAmount : undefined,
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
      completedAt: typeof data.completedAt === 'string' ? data.completedAt : undefined,
    };
  } catch (err) {
    return {
      success: false,
      orderId,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
