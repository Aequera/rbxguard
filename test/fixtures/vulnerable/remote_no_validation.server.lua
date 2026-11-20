-- VULNERABLE: consumes a client arg with no type/range validation at all.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local submit = ReplicatedStorage:WaitForChild("SubmitPayload")

local log = {}
submit.OnServerEvent:Connect(function(player, payload)
	log[#log + 1] = payload
	print("got payload", payload)
end)
