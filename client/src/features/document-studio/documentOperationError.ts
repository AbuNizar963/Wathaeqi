export type DocumentOperationErrorNotice = {
  title: string;
  description?: string;
};

/**
 * Produce a safe, actionable notice without implying a mutation was rolled back.
 */
export function getDocumentOperationErrorNotice(
  error: unknown
): DocumentOperationErrorNotice {
  const message =
    error instanceof Error ? error.message : "تعذر إكمال العملية";
  const isConnectionFailure =
    error instanceof TypeError ||
    /failed to fetch|network|load failed|timed? out|fetch failed/i.test(
      message
    );

  if (isConnectionFailure) {
    return {
      title: "تعذر تأكيد الاتصال بالخادم",
      description:
        "لم نكرر العملية تلقائياً لتجنب تكرار الحفظ أو الإجراء. اترك المحرر مفتوحاً؛ تحقّق من قائمة الوثائق أو سجل الإصدارات قبل إعادة المحاولة، فقد يكون الخادم أكمل العملية قبل انقطاع الاستجابة.",
    };
  }

  return { title: message };
}
