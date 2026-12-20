import { registerElement } from "@chanmeng666/archlang";

registerElement({
  kind: "deskpad",
  keyword: "deskpad",
  idPrefix: () => "deskpad",
  parse: () => ({ kind: "deskpad" }),
  resolve: () => ({ kind: "deskpad" }),
  bounds: () => [],
  render: () => [],
});
