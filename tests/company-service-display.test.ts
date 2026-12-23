import { describe, expect, it } from "vitest";
import { resolveServiceImage, serviceImageByCategory, serviceStartingPrice } from "@/lib/company-service-display";

const service = (title: string, category_name = title) => ({ id: "7c5a7f94-9b19-4afa-a50e-a9a12dfc9615", title, category_id: "d051ab1b-9ec9-4adb-bb43-a784315c9ef4", category_name, image_url: "" });

describe("service starting prices", () => {
  it.each([
    ["Limpeza doméstica", 7000],
    ["Lavandaria e tratamento de roupas", 5000],
    ["Cozinha ao domicílio", 10000],
    ["Lavagem de louças e organização de cozinhas", 4000],
    ["Jardinagem e manutenção de quintais", 8000],
    ["Limpeza de escritórios e estabelecimentos comerciais", 12000],
    ["Limpeza profunda de residências", 15000],
  ])("%s starts at %d Kz", (title, amount) => {
    expect(serviceStartingPrice(service(title))).toBe(amount);
  });
  it("prices cars and motorbikes apart within the same category", () => {
    expect(serviceStartingPrice(service("Lavagem de carros ao domicílio", "Lavagem de viaturas ao domicílio"))).toBe(5000);
    expect(serviceStartingPrice(service("Lavagem de motorizadas ao domicílio", "Lavagem de viaturas ao domicílio"))).toBe(3000);
  });
  it("has no starting price for an unknown service", () => {
    expect(serviceStartingPrice(service("Canalização"))).toBeNull();
  });
});

describe("service illustrative photos", () => {
  it("keeps the service's own photo", () => {
    expect(resolveServiceImage({ ...service("Jardinagem"), image_url: "servicos/a.jpg" })).toBe("servicos/a.jpg");
  });
  it("picks the photo for the kind of service", () => {
    expect(resolveServiceImage(service("Jardinagem e manutenção de quintais"))).toBe(serviceImageByCategory["jardinagem"]);
    expect(resolveServiceImage(service("Lavagem de carros ao domicílio", "Lavagem de viaturas ao domicílio"))).toBe(serviceImageByCategory["lavagem-viaturas"]);
  });
});
