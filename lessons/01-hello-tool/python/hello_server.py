from mcp.server import MCPServer

mcp = MCPServer("hello", version="1.0.0")


@mcp.tool()
def say_hello(name: str) -> str:
    """Greet a person by name. Use this when the user asks to be greeted."""
    return f"Hello, {name}!"


if __name__ == "__main__":
    mcp.run()
