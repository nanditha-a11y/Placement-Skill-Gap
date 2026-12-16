import urllib.request
import json

OLLAMA_CHAT_URL = "http://127.0.0.1:11434/api/chat"
DEFAULT_MODEL = "placement-coach"


def ask_placement_coach(prompt: str, system_prompt: str | None = None, temperature: float = 0.3) -> str:
    """Query the fine-tuned local Qwen2.5-7B placement-coach model served via Ollama."""
    messages = []
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})

    payload = json.dumps({
        "model": DEFAULT_MODEL,
        "messages": messages,
        "stream": False,
        "options": {"temperature": temperature, "num_ctx": 4096},
    }).encode("utf-8")

    req = urllib.request.Request(
        OLLAMA_CHAT_URL,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data.get("message", {}).get("content", "").strip()


if __name__ == "__main__":
    print(ask_placement_coach("Give me 2 quantified resume bullet templates for a Data Analyst project using SQL and Power BI."))
