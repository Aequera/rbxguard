-- VULNERABLE: a LocalScript trying to set its own currency. Does not replicate,
-- and signals that currency logic wrongly lives on the client.
local player = game:GetService("Players").LocalPlayer
local leaderstats = player:WaitForChild("leaderstats")

leaderstats.Coins.Value = 999999
