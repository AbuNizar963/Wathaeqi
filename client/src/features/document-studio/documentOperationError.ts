export function getDocumentOperationErrorNotice(error: unknown) {
  const message = error instanceof Error ? error.message : "تعذر إكمال العملية";
  const httpStatus =
    error && typeof error === "object" && "data" in error
      ? (error as { data?: { httpStatus?: unknown } }).data?.httpStatus
      : undefined;
  if (httpStatus === 401) {
    return {
      title: "انتهت جلستك",
      description:
        "سجّل الدخول مجدداً ثم تحقق من قائمة الوثائق قبل إعادة المحاولة؛ تعديلاتك الحالية باقية في هذه الصفحة ولم تُفقد.",
    };
  }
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
