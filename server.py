import json
import os
import socket
import threading
import time
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("PORT", 8081))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ORDERS_FILE = os.path.join(BASE_DIR, "orders.json")
CONFIG_FILE = os.path.join(BASE_DIR, "config.json")
LOCK = threading.Lock()


def load_config():
    if not os.path.exists(CONFIG_FILE):
        return {"menu": None, "waiters": None}
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"menu": None, "waiters": None}


def save_config(cfg):
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def load_orders():
    if not os.path.exists(ORDERS_FILE):
        return []
    try:
        with open(ORDERS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def save_orders(orders):
    with open(ORDERS_FILE, "w", encoding="utf-8") as f:
        json.dump(orders, f, ensure_ascii=False, indent=2)


class RestaurantHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/network-info":
            self.send_json(200, {"lanIp": get_lan_ip(), "port": PORT})
            return

        if parsed.path == "/api/config":
            with LOCK:
                cfg = load_config()
            self.send_json(200, cfg)
            return

        if parsed.path == "/api/orders":
            qs = parse_qs(parsed.query)
            session_id = qs.get("sessionId", [None])[0]
            table_filter = qs.get("table", [None])[0]
            include_paid = qs.get("includePaid", ["0"])[0] == "1"
            with LOCK:
                orders = load_orders()
            if not include_paid:
                orders = [o for o in orders if o.get("status") != "payee"]
            if table_filter:
                orders = [o for o in orders if str(o.get("table", "")).lower() == table_filter.strip().lower()]
            elif session_id:
                orders = [o for o in orders if o.get("sessionId") == session_id]
            self.send_json(200, {"orders": orders})
            return

        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/orders":
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json(400, {"error": "JSON invalide"})
                return

            items = data.get("items") or []
            if not items:
                self.send_json(400, {"error": "Le panier est vide"})
                return

            table = str(data.get("table") or "").strip()
            customer_name = str(data.get("customerName") or "").strip()
            if not table and not customer_name:
                self.send_json(400, {"error": "Table ou nom du demandeur requis"})
                return

            order = {
                "id": f"CMD-{uuid.uuid4().hex[:6].upper()}",
                "table": table or "Comptoir",
                "customerName": customer_name,
                "sessionId": str(data.get("sessionId") or ""),
                "items": items,
                "total": data.get("total", 0),
                "notes": str(data.get("notes") or "").strip(),
                "status": "nouvelle",
                "createdAt": int(time.time() * 1000),
            }

            with LOCK:
                orders = load_orders()
                orders.insert(0, order)
                save_orders(orders)

            self.send_json(201, {"order": order})
            return

        if parsed.path == "/api/config":
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json(400, {"error": "JSON invalide"})
                return
            with LOCK:
                cfg = load_config()
                if "menu" in data:
                    cfg["menu"] = data["menu"]
                if "waiters" in data:
                    cfg["waiters"] = data["waiters"]
                save_config(cfg)
            self.send_json(200, cfg)
            return

        if parsed.path == "/api/tables/settle":
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json(400, {"error": "JSON invalide"})
                return

            table_name = str(data.get("table") or "").strip().lower()
            if not table_name:
                self.send_json(400, {"error": "Numéro de table requis"})
                return

            with LOCK:
                orders = load_orders()
                count = 0
                now_ms = int(time.time() * 1000)
                for order in orders:
                    if str(order.get("table", "")).strip().lower() == table_name and order.get("status") != "payee":
                        order["status"] = "payee"
                        order["updatedAt"] = now_ms
                        order["paidAt"] = now_ms
                        if data.get("paidBy"):
                            order["paidBy"] = str(data.get("paidBy")).strip()
                        if data.get("paymentMethod"):
                            order["paymentMethod"] = str(data.get("paymentMethod")).strip()
                        count += 1
                save_orders(orders)

            self.send_json(200, {"settledCount": count})
            return

        self.send_json(404, {"error": "Endpoint introuvable"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/orders/"):
            order_id = parsed.path.split("/api/orders/", 1)[1].strip("/")
            try:
                data = self.read_json_body()
            except Exception:
                self.send_json(400, {"error": "JSON invalide"})
                return

            new_status = data.get("status")
            allowed = {"nouvelle", "en_preparation", "prete", "servie", "payee"}
            if new_status not in allowed:
                self.send_json(400, {"error": "Statut invalide"})
                return

            with LOCK:
                orders = load_orders()
                updated = None
                for order in orders:
                    if order["id"] == order_id:
                        order["status"] = new_status
                        order["updatedAt"] = int(time.time() * 1000)
                        for field in ("servedBy", "servedAt", "paidBy", "paidAt", "paymentMethod"):
                            if data.get(field) is not None:
                                order[field] = data[field]
                        updated = order
                        break
                if not updated:
                    self.send_json(404, {"error": "Commande introuvable"})
                    return
                save_orders(orders)

            self.send_json(200, {"order": updated})
            return

        self.send_json(404, {"error": "Endpoint introuvable"})


if __name__ == "__main__":
    lan_ip = get_lan_ip()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), RestaurantHandler)
    print(f"Serveur L'Atelier 3D actif sur http://localhost:{PORT} et http://{lan_ip}:{PORT}")
    print(f"Ecran Cuisine (KDS) : http://localhost:{PORT}/cuisine.html")
    server.serve_forever()
