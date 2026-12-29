import { maskBrand } from "../lib/derive";

interface Props {
  network: string;
  bin: string;
  lastFour: string;
  holder: string;
  product: string;
}

export function CreditCard({ network, bin, lastFour, holder, product }: Props) {
  return (
    <div className="rounded-2xl bg-indigo text-white flex flex-col justify-between" style={{ height: 178, padding: 18 }}>
      <div className="flex justify-between items-start gap-2">
        <span className="font-bold" style={{ fontSize: 11 }}>{maskBrand(product)}</span>
        {/* The chip of the card. */}
        <div className="flex-none rounded-[5px]" style={{ width: 30, height: 22, background: "#d9bb6a" }} />
      </div>

      <div className="font-mono" style={{ fontSize: 15, letterSpacing: "0.12em" }}>
        {bin.slice(0, 4)} ···· ···· {lastFour}
      </div>

      <div className="flex justify-between items-end">
        <div>
          <div style={{ fontSize: 12 }}>{holder}</div>
          <div style={{ fontSize: 10, opacity: 0.8 }}>Expires 08/27</div>
        </div>
        <span className="font-bold italic" style={{ fontSize: 18, letterSpacing: "-0.02em" }}>
          {maskBrand(network.toUpperCase())}
        </span>
      </div>
    </div>
  );
}
