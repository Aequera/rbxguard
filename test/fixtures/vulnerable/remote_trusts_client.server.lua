-- VULNERABLE: trusts a client-reported cooldown value (named like an
-- authoritative concept) and uses it directly with no validation.
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local useAbility = ReplicatedStorage:WaitForChild("UseAbility")

useAbility.OnServerEvent:Connect(function(player, cooldown)
	task.wait(cooldown)
	player:SetAttribute("AbilityReady", true)
end)
