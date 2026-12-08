import { getKnowledge } from "../prompts/systemPrompt.js";

export interface Product {
  sku: string;
  name: string;
  /** Display text: the gift card has more than one price. */
  price: string;
  colors: string[];
  detail: string;
}

export type MessageUi =
  | { type: "categories"; title: string; categories: string[] }
  | { type: "products"; title: string; category: string; products: Product[] }
  | { type: "refund_help"; ticket?: { id: string; createdAt: Date } };

/** `content` is the text form, used by AI history and by clients that ignore `ui`. */
export interface Reply {
  content: string;
  ui?: MessageUi;
}

const PRODUCT_LINE_RE = /^- (NS-\d{4}) \| ([^|]+) \| (\$[^|]+) \| ([^|]+) \| ([^|]+)$/;

/** Read `## Category` sections and their `- SKU | name | price | colors | detail` lines. */
export function parseCatalog(knowledge: string): ReadonlyMap<string, Product[]> {
  const categories = new Map<string, Product[]>();
  let category = "";

  for (const line of knowledge.split("\n")) {
    if (line.startsWith("#")) {
      category = line.startsWith("## ") ? line.slice(3).trim() : "";
      continue;
    }
    if (!line.startsWith("- NS-")) continue;

    const match = PRODUCT_LINE_RE.exec(line.trim());
    if (!match || !category) throw new Error(`Malformed product line in the KB: ${line}`);
    const [, sku, name, price, colors, detail] = match;
    const products = categories.get(category) ?? [];
    products.push({
      sku,
      name: name.trim(),
      price: price.trim(),
      colors: colors.split(",").map((color) => color.trim()),
      detail: detail.trim(),
    });
    categories.set(category, products);
  }

  if (!categories.size) throw new Error("The KB contains no products");
  return categories;
}

let catalog: ReadonlyMap<string, Product[]> | undefined;

export function getCatalog(): ReadonlyMap<string, Product[]> {
  catalog ??= parseCatalog(getKnowledge(""));
  return catalog;
}

export function categoryMessage(category: string): string {
  return `Show me ${category}`;
}

export function categoriesReply(): Reply {
  const categories = [...getCatalog().keys()];
  return {
    content: `We have these categories: ${categories.join(", ")}. Which would you like to see?`,
    ui: { type: "categories", title: "What are you looking for?", categories },
  };
}

export function productsReply(category: string): Reply | undefined {
  const products = getCatalog().get(category);
  if (!products) return undefined;

  const title = `Our ${category}`;
  const lines = products.map((p) => `- ${p.name} (${p.sku}), ${p.price}`);
  return {
    content: `${title}:\n${lines.join("\n")}`,
    ui: { type: "products", title, category, products },
  };
}
