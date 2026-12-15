"""Run with python tests/browser_findings.py after installing Playwright and Chromium.

Uses the local public HTML, PyMuPDF and Playwright's headless Chromium.
CHROMIUM_EXECUTABLE_PATH can point to an existing browser installation.
"""
import json
import os
import re
import unittest
from pathlib import Path

import fitz
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def room_project(source):
    return {
        "metadata": {"source": source}, "drawing": {}, "labels": [],
        "rooms": [{
            "id": "kitchen", "name": "Cocina <prueba>", "source": "cad",
            "label_ids": [], "flags": [], "reviewed": True,
            "geometry": {"type": "Polygon", "coordinates": [
                [[0, 0], [4, 0], [4, 3], [0, 3], [0, 0]]
            ]},
        }],
    }


class FindingsReports(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.driver = sync_playwright().start()
        cls.addClassCleanup(cls.driver.stop)
        cls.browser = cls.driver.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE_PATH"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.page.set_default_timeout(5000)
        self.page.add_init_script("window.printCalls = 0; window.print = () => window.printCalls++")
        self.external = []
        self.page.on("request", lambda req: self.external.append(req.url)
                     if req.url.startswith(("https://", "http://")) else None)

    def open_report(self, trigger):
        self.page.locator(trigger).click()
        dialog = self.page.get_by_role("dialog")
        expect(dialog).to_be_visible()
        return dialog

    def close_report(self):
        self.page.get_by_role("button", name="Volver al proyecto").click()
        expect(self.page.locator("#obra-findings")).to_have_count(0)

    def print_report(self, note):
        self.page.get_by_label("Observaciones (opcional)").fill(note)
        self.page.get_by_role("button", name="Imprimir o guardar PDF").click()
        self.assertEqual(self.page.evaluate("window.printCalls"), 1)
        # Exercise actual print media and pagination, rather than just checking window.print.
        with fitz.open(stream=self.page.pdf(format="A4"), filetype="pdf") as pdf:
            text = " ".join(" ".join(page.get_text().split()) for page in pdf)
        self.assertIn(note, text)
        self.assertNotIn("Imprimir o guardar PDF", text)
        self.assertNotIn("Volver al proyecto", text)
        return text

    def test_manual_budget_uses_current_estimate_and_preserves_regular_printing(self):
        self.page.goto((ROOT / "index.html").as_uri())
        self.page.locator("#homeStudio").click()
        dialog = self.open_report("#findingsBtn")
        expect(dialog).to_contain_text("Aún no se han agregado rubros")
        expect(dialog).to_contain_text("ficticio")
        self.close_report()

        expect(self.page.locator("#selName")).to_contain_text("Cocina")
        self.page.locator("#addItem").click()
        self.page.locator("#reviewBudget").click()
        self.page.locator("#markup").fill("10")
        total = self.page.locator("#grandTotal").inner_text()
        dialog = self.open_report("#findingsBtn")
        expect(dialog).to_contain_text("Cocina")
        expect(dialog).to_contain_text("Instalación de piso")
        expect(dialog).to_contain_text(total)
        self.assertIn("Instalación de piso", self.print_report("Verificar el acabado junto a la puerta."))
        self.close_report()

        self.page.locator("#printBtn").click()
        self.assertEqual(self.page.evaluate("window.printCalls"), 2)
        dialog = self.open_report("#findingsBtn")
        expect(dialog.get_by_label("Observaciones (opcional)")).to_have_value("Verificar el acabado junto a la puerta.")
        self.assertFalse(self.external)

    def load_review_project(self, name):
        self.page.locator("#load").set_input_files({
            "name": "plano.json", "mimeType": "application/json",
            "buffer": json.dumps(room_project(name)).encode(),
        })
        expect(self.page.locator("#filename")).to_have_text(name)

    def test_room_report_handles_review_pricing_invalidation_and_project_isolation(self):
        self.page.goto((ROOT / "static/own-plans/index.html").as_uri())
        self.load_review_project("Plano cocina")
        dialog = self.open_report("#room-findings")
        expect(dialog).to_contain_text("Cocina <prueba>")
        expect(dialog).not_to_contain_text(re.compile(r"12(?:[,.]00)?\s*m²"))
        self.close_report()

        self.page.locator("#scale").check()
        self.page.locator("#rooms button").click()
        self.page.locator("#reviewbtn").click()
        self.page.locator('.mast nav a[href="#qty-panel"]').click()
        self.page.locator("#qty-add").click()
        dialog = self.open_report("#room-findings")
        expect(dialog).to_contain_text(re.compile(r"13[,.]20?\s*m²"))
        line = dialog.get_by_role("row").filter(has_text="· Piso")
        expect(line.get_by_role("cell").nth(6)).to_have_text("Pendiente")
        self.close_report()

        self.page.locator('.mast nav a[href="#qty-panel"]').click()
        self.page.locator("#qty-price").fill("0")
        self.page.locator("#qty-add").click()
        dialog = self.open_report("#room-findings")
        line = dialog.get_by_role("row").filter(has_text="· Piso")
        expect(line.get_by_role("cell").nth(6)).to_contain_text(re.compile(r"0[,.]00"))
        self.close_report()

        # Confirming the supplier now updates this room's existing floor line.
        self.page.locator('.mast nav a[href="#supplier-panel"]').click()
        self.page.locator("#sp-offer-details > summary").click()
        self.page.locator("#sp-product").fill("Baldosa de prueba")
        self.page.locator("#sp-offer-material").select_option("ceramic")
        self.page.locator("#sp-offer-finish").select_option("plain")
        self.page.locator("#sp-unit").select_option("box")
        self.page.locator("#sp-price").fill("12")
        self.page.locator("#sp-coverage").fill("2")
        self.page.locator("#sp-url").fill("https://example.com/baldosa-de-prueba")
        self.page.locator("#sp-form button[type=submit]").click()
        dialog = self.open_report("#room-findings")
        line = dialog.get_by_role("row").filter(has_text="· Piso")
        expect(line.get_by_role("cell").nth(6)).to_contain_text(re.compile(r"84[,.]00"))
        expect(dialog).to_contain_text("Baldosa de prueba")
        expect(dialog).to_contain_text("7 cajas")
        expect(dialog).to_contain_text(re.compile(r"84[,.]00"))
        self.assertIn("Cocina <prueba>", self.print_report("Revisar la junta con el pasillo."))
        self.close_report()

        self.page.locator("#scale").uncheck()
        dialog = self.open_report("#room-findings")
        expect(dialog).not_to_contain_text(re.compile(r"13[,.]20?\s*m²"))
        expect(dialog).not_to_contain_text("Baldosa de prueba")
        self.close_report()
        self.load_review_project("Segundo plano")
        dialog = self.open_report("#room-findings")
        expect(dialog).to_contain_text("Segundo plano")
        expect(dialog.get_by_label("Observaciones (opcional)")).to_have_value("")
        self.assertFalse(self.external)


if __name__ == "__main__":
    unittest.main()
