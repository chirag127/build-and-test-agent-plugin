# Step debugging with a debug adapter

The Debug Adapter Protocol (DAP) lets a tool set breakpoints, step and read
variables in a running program. Use it when logs cannot show the state you
need, such as a value that changes between two lines.

## Options

- **A DAP MCP server**, if one is installed and connected. Check `/mcp`
  first. Use its tools to launch, set a breakpoint, continue and read the
  stack and variables.
- **The runtime's own debugger** when no MCP server is available:

| Runtime | Command |
| --- | --- |
| Node.js | `node --inspect-brk app.js`, or `node inspect app.js` for a CLI debugger |
| Python | `python -m pdb script.py`, or `debugpy` if installed |
| Go | `dlv debug` or `dlv test`, if Delve is installed |
| Rust, C, C++ | `lldb` or `gdb`, if installed |
| Java | `jdb`, or the JDWP agent flag |

Check a tool exists before using it. Do not install debuggers without
approval.

## Method

1. Start from the feedback loop. The breakpoint goes where a hypothesis says
   the state turns wrong.
2. Record what you expected and what you saw at each stop.
3. Move the breakpoint toward the first wrong value.
4. Stop the debug session and any process it started before reporting.

## Limits

- Interactive debuggers need a terminal that stays open. Prefer
  non-interactive scripts (`node inspect` with commands piped in, `pdb`
  commands in a file) inside an agent.
- Never attach a debugger to a production process.
