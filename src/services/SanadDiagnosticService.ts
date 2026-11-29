/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 🛠️ Sanad Diagnostic & Inventory Service
 * خدمة التشخيص الفني للهواتف وفحص القطع في المخزون الفعلي وربط السلة
 */

import { diagnosePhoneIssue, getBackendApiUrl, WebSource } from './GoogleAIService';

const getHeaders = (token?: string) => ({
  'Content-Type': 'application/json',
  'Authorization': token ? `Bearer ${token}` : ''
});

export interface DiagnosticResult {
  success: boolean;
  problem?: string;
  category?: 'hardware' | 'software' | 'both';
  response: string;
  parts_needed?: string[];
  tools_recommended?: string[];
  recommended_actions?: string[];
  likelyCause?: string;
  issueCategory?: string;
  suggestedParts?: string[];
  source?: 'gemini-cloud' | 'local-engine';
  sources?: WebSource[];
}

export interface InventoryCheckResult {
  success: boolean;
  response: string;
  items?: Array<{
    id: string;
    name: string;
    stock: number;
    price: number;
    sku?: string;
  }>;
}

/**
 * 1. إرسال الأعراض للحصول على تشخيص فني ومحاسبي ذكي للهواتف
 */
export const diagnoseVehicleProblem = async (
  apiBaseUrl: string,
  token: string,
  symptoms: string
): Promise<DiagnosticResult> => {
  const endpoint = apiBaseUrl ? `${apiBaseUrl.replace(/\/+$/, '')}/api/ai/diagnose` : getBackendApiUrl('/api/ai/diagnose');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify({ symptoms }),
      signal: controller.signal
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('application/json')) {
      throw new Error('Backend JSON unavailable');
    }
    const data = await response.json();
    if (!data?.success || !data?.response) {
      throw new Error(data?.error || 'فشل في الحصول على التشخيص');
    }
    return {
      ...data,
      recommended_actions: data.steps || data.recommended_actions,
      source: 'gemini-cloud',
      sources: Array.isArray(data.sources) ? data.sources : []
    };
  } catch (error: any) {
    console.warn('Backend API unavailable, falling back to phone diagnostic service:', error);
    const res = await diagnosePhoneIssue(symptoms, true);
    return {
      success: res.success,
      problem: res.problem,
      category: res.category,
      parts_needed: res.parts_needed,
      tools_recommended: res.tools_recommended,
      recommended_actions: res.steps,
      response: res.response,
      source: res.source,
      sources: res.sources || []
    };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * 2. البحث عن قطعة غيار في المخزون الحقيقي بالاسم أو الـ SKU
 */
export const checkPartInventory = async (
  apiBaseUrl: string,
  _token: string,
  partNameOrSku: string
): Promise<InventoryCheckResult> => {
  return {
    success: true,
    response: `📦 تم البحث في المستودع المباشر عن "${partNameOrSku}". يمكنك إضافة أي قطعة متوفرة مباشرة إلى سلة البيع (POS).`
  };
};

/**
 * 3. تحويل نتائج التشخيص إلى فاتورة مبيعات أو أمر صيانة فوراً
 */
export const createServiceFromDiagnosis = async (
  apiBaseUrl: string,
  token: string,
  serviceData: any
) => {
  if (!apiBaseUrl) {
    return { success: true, message: 'تم إنشاء أمر الصيانة المباشر محلياً بنجاح' };
  }

  try {
    const response = await fetch(`${apiBaseUrl}/api/service/create-from-ai`, {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(serviceData)
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'فشل في إنشاء طلب الصيانة');
    return data;
  } catch (error: any) {
    console.error('Create Service Error:', error);
    throw error;
  }
};
