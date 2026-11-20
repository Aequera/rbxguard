-- SAFE: validates types and ranges, uses a server-side price table, debounces
-- per player, and derives the currency change on the server.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local buy = ReplicatedStorage:WaitForChild("BuyItem")

local PRICES = { sword = 100, shield = 250 }
local lastBuy = {}

buy.OnServerEvent:Connect(function(player, itemId, amount)
	-- debounce
	local now = os.clock()
	if lastBuy[player] and now - lastBuy[player] < 1 then
		return
	end
	lastBuy[player] = now

	-- validate every client argument
	if typeof(itemId) ~= "string" then return end
	if typeof(amount) ~= "number" or amount <= 0 or amount ~= math.floor(amount) or amount > 99 then
		return
	end

	local price = PRICES[itemId]
	if not price then return end

	local stats = player:FindFirstChild("leaderstats")
	if not stats then return end
	local cost = price * amount
	if stats.Cash.Value < cost then return end

	stats.Cash.Value = stats.Cash.Value - cost
end)
