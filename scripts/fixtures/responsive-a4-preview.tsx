import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import ResponsiveA4Preview from "../../client/src/features/document-studio/ResponsiveA4Preview";
import { Button } from "../../client/src/components/ui/button";
import { Switch } from "../../client/src/components/ui/switch";
import DocumentColorControl from "../../client/src/features/document-studio/DocumentColorControl";
import "../../client/src/index.css";
import "../../client/src/features/document-studio/documentStudioDesktop.css";

function Fixture() {
  const pageRef = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [controlled, setControlled] = useState(true);
  const [text, setText] = useState("نص عربي قابل للتحرير");
  const [color, setColor] = useState("#2B2B2B");
  return (
    <main
      dir="rtl"
      style={{ padding: 12, maxWidth: 1440, marginInline: "auto" }}
    >
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
      >
        <button onClick={() => setLong(value => !value)}>
          تبديل طول الوثيقة
        </button>
        <button onClick={() => setMounted(value => !value)}>
          تبديل المعاينة
        </button>
        <button onClick={() => setControlled(value => !value)}>
          تبديل أدوات التحكم
        </button>
      </div>
      <section
        className="document-studio-editor-card document-view-glass-card"
        style={{ padding: 12 }}
      >
        <div className="document-edit-toolbar document-studio-editor-heading">
          <div className="document-edit-heading">
            <h2>إعداد وثيقة جديدة بعنوان طويل لا يتجاوز مساحة العرض</h2>
            <span className="document-edit-status">كل التغييرات محفوظة</span>
            <p className="document-edit-metadata">
              الرقم الرسمي: <bdi>DOC-2026-9999999999999999999</bdi>
            </p>
          </div>
          <div className="document-edit-actions">
            <Button className="document-edit-save">حفظ الوثيقة</Button>
            <Button variant="secondary">إصدار الوثيقة</Button>
            <Button variant="outline">معاينة الوثيقة</Button>
            <Button variant="outline">قائمة الوثائق</Button>
          </div>
        </div>
        <div className="document-studio-editor-fields">
          <section className="document-edit-section">
            <h3>بيانات الوثيقة</h3>
            <div className="document-edit-field-grid grid grid-cols-1 md:grid-cols-2 gap-3">
              <label>
                اسم الوثيقة
                <input
                  aria-label="اسم الوثيقة"
                  placeholder="أدخل اسم الوثيقة"
                />
              </label>
              <label>
                التصنيف
                <select aria-label="التصنيف">
                  <option>
                    تصنيف طويل لا ينبغي أن يفرض عرضًا أكبر من شاشة الهاتف
                  </option>
                </select>
              </label>
            </div>
            <div className="document-edit-formatting-toggle flex items-center gap-3 min-h-11">
              <label htmlFor="fixture-format-toggle">تخصيص التنسيق</label>
              <Switch
                id="fixture-format-toggle"
                dir="ltr"
                className="min-h-0"
              />
            </div>
            <DocumentColorControl
              id="fixture-font-color"
              value={color}
              disabled={false}
              onChange={setColor}
            />
          </section>
        </div>
        <div className="document-view-preview-panel">
          {mounted ? (
            <ResponsiveA4Preview pageRef={pageRef} showControls={controlled}>
              <div
                style={{
                  height: long ? 3100 : 200,
                  color: "#111",
                  background: "white",
                }}
              >
                <label htmlFor="preview-test-text">محتوى الوثيقة</label>
                <input
                  id="preview-test-text"
                  aria-label="نص الورقة"
                  value={text}
                  onChange={event => setText(event.target.value)}
                />
                <p
                  style={{ marginTop: long ? 2900 : 80 }}
                  data-testid="last-line"
                >
                  السطر الأخير من محتوى الوثيقة
                </p>
              </div>
            </ResponsiveA4Preview>
          ) : null}
        </div>
      </section>
      <footer style={{ height: 1000, paddingTop: 20 }}>
        نهاية مساحة العمل
      </footer>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
