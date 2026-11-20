-- VULNERABLE: server invokes the client and waits on the result.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local rf = ReplicatedStorage:WaitForChild("AskClient")

local function askFirstPlayer()
	local player = game:GetService("Players"):GetPlayers()[1]
	local answer = rf:InvokeClient(player, "are-you-there")
	return answer
end

return askFirstPlayer
