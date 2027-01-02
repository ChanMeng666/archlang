"""Python entry point to ArchLang by Chan Meng (https://archlang.uk).

The compiler is the npm package ``@chanmeng666/archlang``; this package runs it through ``npx``.
"""

from ._run import ArchLangError, compile

__version__ = "1.0.0"
__all__ = ["ArchLangError", "compile"]
