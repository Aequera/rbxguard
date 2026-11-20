-- SAFE: an ordinary ModuleScript. Requires by instance reference (not asset id),
-- no loadstring/getfenv, no obfuscation, no remote handlers.
local Config = require(script.Parent:WaitForChild("Config"))

local M = {}

function M.format(n)
	return string.format("%d coins", n)
end

function M.clampLevel(level)
	return math.clamp(level, 1, Config.MaxLevel)
end

return M
