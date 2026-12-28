export function getDocumentOperationErrorNotice(error: unknown) {
  const message =
    error instanceof Error ? error.message : "تعذر إكمال العملية";
  const isConnectionFailure =
    error instanceof TypeError ||
    /fetch|network|load failed|timeout|timed out/i.test(message);

  if (!isConnectionFailure) return { title: message };

  return {
    title: "تعذر تأكيد الاتصال بالخادم",
    description:
      "لم نكرر العملية تلقائياً لتجنب تكرار الحفظ أو الإجراء. اترك المحرر مفتوحاً؛ تحقّق من قائمة الوثائق أو سجل الإصدارات قبل إعادة المحاولة، فقد يكون الخادم أكمل العملية قبل انقطاع الاستجابة.",
  };
}
