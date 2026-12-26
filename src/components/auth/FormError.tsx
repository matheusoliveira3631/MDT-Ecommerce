export function FormError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="m-0 text-sm font-bold text-error">
      {children}
    </p>
  );
}
