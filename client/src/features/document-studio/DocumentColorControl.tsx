import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const QUICK_COLORS = [
  { value: "#2B2B2B", label: "رمادي داكن" },
  { value: "#000000", label: "أسود" },
  { value: "#1E3A5F", label: "كحلي" },
  { value: "#166534", label: "أخضر داكن" },
  { value: "#7F1D1D", label: "أحمر داكن" },
];

export default function DocumentColorControl({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="document-edit-color-control space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        لون الخط
      </label>
      <div className="document-edit-color-value flex items-center gap-3 rounded-md border bg-background p-2">
        <Input
          id={id}
          type="color"
          value={value}
          onChange={event => onChange(event.target.value)}
          disabled={disabled}
          aria-describedby={`${id}-value`}
          className="size-11 shrink-0 cursor-pointer p-1"
        />
        <output
          id={`${id}-value`}
          htmlFor={id}
          dir="ltr"
          className="font-mono text-sm text-foreground"
        >
          {value.toUpperCase()}
        </output>
      </div>
      <div
        className="document-edit-color-choices flex flex-wrap gap-2"
        role="group"
        aria-label="ألوان خط سريعة"
      >
        {QUICK_COLORS.map(color => (
          <Button
            key={color.value}
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            disabled={disabled}
            aria-label={`${color.label} ${color.value}`}
            aria-pressed={value.toUpperCase() === color.value}
            title={`${color.label} ${color.value}`}
            onClick={() => onChange(color.value)}
          >
            <span
              aria-hidden="true"
              className="size-5 rounded-full border border-black/20 ring-1 ring-white/30"
              style={{ backgroundColor: color.value }}
            />
          </Button>
        ))}
      </div>
    </div>
  );
}
