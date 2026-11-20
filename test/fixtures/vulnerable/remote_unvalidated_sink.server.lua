-- VULNERABLE: grants currency straight from a client-sent number, no checks,
-- no debounce. An exploiter fires this with any amount for infinite cash.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local giveCash = ReplicatedStorage:WaitForChild("GiveCash")

giveCash.OnServerEvent:Connect(function(player, n)
	local stats = player:FindFirstChild("leaderstats")
	stats.Cash.Value = stats.Cash.Value + n
end)
