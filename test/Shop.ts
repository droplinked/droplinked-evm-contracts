import { expect } from 'chai';
import { ethers, upgrades } from 'hardhat';
import { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/signers';
import {
	DropShopDeployer,
	DroplinkedToken,
	DropShop,
	DroplinkedPaymentProxy,
} from '../typechain-types';
import { ProductStructOutput } from '../typechain-types/contracts/interfaces/IDIP1';
import dotenv from 'dotenv';
import { bytecode } from '../artifacts/contracts/base/Shop.sol/DropShop.json';
dotenv.config();

enum ProductType {
	DIGITAL,
	POD,
	PHYSICAL,
}

enum NFTType {
	ERC1155,
	ERC721,
}

async function getProductId(nftAddress: string, tokenId: number) {
	const hash = ethers.keccak256(
		ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], [nftAddress, tokenId])
	);
	const hashAsUint256 = ethers.toBigInt(hash);
	return hashAsUint256.toString();
}

describe('Shop', function () {
	let owner: HardhatEthersSigner;
	let firstUser: HardhatEthersSigner;
	let secondUser: HardhatEthersSigner;
	let deployer: DropShopDeployer;
	let shopAddress: string;
	let nftAddress: string;
	let nftContract: DroplinkedToken;
	let shopContract: DropShop;
	let paymentProxy: DroplinkedPaymentProxy;

	beforeEach(async function () {
		[owner, firstUser, secondUser] = await ethers.getSigners();
		const ChainLink = await ethers.getContractFactory('ChainLinkTest');
		const chainlink = await ChainLink.deploy();
		const Deployer = await ethers.getContractFactory('DropShopDeployer');
		deployer = (await upgrades.deployProxy(Deployer, [120, secondUser.address, 100], {
			initializer: 'initialize',
		})) as any;
		const PaymentProxy = await ethers.getContractFactory('DroplinkedPaymentProxy');
		this.paymentProxy = (await PaymentProxy.deploy(120, await chainlink.getAddress())) as any;
		// address usdcTokenAddress, address routerAddress, address nativeTokenWrapper
		const constructorArgs = [
			'ShopName',
			'Los Angeles',
			owner.address,
			'https://127.0.0.1/lol.png',
			'Desc',
			await deployer.getAddress(),
		];
		const bytecodeWithArgs = ethers.AbiCoder.defaultAbiCoder().encode(
			['string', 'string', 'address', 'string', 'string', 'address'],
			constructorArgs
		);
		await deployer
			.connect(owner)
			.deployShop(
				bytecode + bytecodeWithArgs.split('0x')[1],
				'0x0000000000000000000000000000000000000000000000000000000000000001'
			);
		shopAddress = await deployer.shopAddresses(Number(await deployer.shopCount()) - 1);
		nftAddress = await deployer.nftContracts(Number(await deployer.shopCount()) - 1);
		nftContract = await ethers.getContractAt('DroplinkedToken', nftAddress);
		shopContract = await ethers.getContractAt('DropShop', shopAddress);
	});

	describe('Deployment', function () {
		it('Should deploy shop', async function () {
			console.log(`NFT deployed to: ${await nftContract.getAddress()}`);
			console.log(`Shop deployed to: ${await shopContract.getAddress()}`);
			console.log(
				`Shop Owner: ${await shopContract.owner()} , owner account: ${await owner.getAddress()}`
			);
		});

		it('Should set the right fee', async function () {
			expect(await deployer.droplinkedFee()).to.equal(100);
		});
	});

	describe('Set & Update heartbeat', function () {
		it('Should update the heartbeat with owner account', async function () {
			await deployer.connect(owner).setHeartbeat(4000);
			expect(await deployer.getHeartbeat()).to.equal(4000);
		});
		it('should not update the heartbeat with other account', async function () {
			await expect(
				deployer.connect(firstUser).setHeartbeat(4000)
			).to.be.revertedWithCustomError(deployer, 'OwnableUnauthorizedAccount');
		});
	});

	describe('Set & update fee', function () {
		it('Should update the fee to given number using owner account', async function () {
			await deployer.connect(owner).setDroplinkedFee(200);
			expect(await deployer.getDroplinkedFee()).to.equal(200);
		});
		it('Should not update the fee to given number using other account', async function () {
			await expect(
				deployer.connect(firstUser).setDroplinkedFee(200)
			).to.be.revertedWithCustomError(deployer, 'OwnableUnauthorizedAccount');
		});
	});

	describe('Mint', function () {
		it('Should mint 1000 tokens via ERC1155', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			expect(await nftContract.balanceOf(await shopContract.getAddress(), 1)).to.equal(1000);
		});

		it('Should mint the same product with the same token_id', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			expect(await nftContract.balanceOf(await shopContract.getAddress(), 1)).to.equal(2000);
			let result: ProductStructOutput;

			result = await shopContract.getProduct(await getProductId(nftAddress, 1));
			expect(result.tokenId).to.equal(1);
			expect(result.nftType).to.equal(NFTType.ERC1155);
		});

		it('Should set the right product metadata', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			expect(await nftContract.balanceOf(await shopContract.getAddress(), 1)).to.equal(1000);
			const tokenURI = await nftContract.uris(1);
			expect(tokenURI).to.equal('ipfs.io/ipfs/randomhash');
		});
	});

	describe('Publish request', function () {
		it('Should publish a request', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			const affiliateReq = await shopContract.affiliateRequests(0);
			expect(affiliateReq.isConfirmed).to.equal(false);
			expect(affiliateReq.publisher).to.equal(firstUser.address);
			expect(affiliateReq.productId).to.equal(await getProductId(nftAddress, 1));
		});

		it('Should publish publish a request with the right data', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			const affiliateReq = await shopContract.affiliateRequests(0);
			expect(affiliateReq.isConfirmed).to.equal(false);
			expect(affiliateReq.publisher).to.equal(firstUser.address);
			expect(affiliateReq.productId).to.equal(await getProductId(nftAddress, 1));
		});

		it('Should not publish a request twice', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			await expect(
				shopContract.connect(firstUser).requestAffiliate(await getProductId(nftAddress, 1))
			).to.be.revertedWithCustomError(shopContract, 'AlreadyRequested');
		});
	});

	describe('AcceptRequest', function () {
		it('Should accept a request', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			await shopContract.connect(owner).approveRequest(0);
			const affiliateReq = await shopContract.affiliateRequests(0);
			expect(affiliateReq.isConfirmed).to.equal(true);
		});
		it('Should not accept a request if it is not the producer', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			await expect(
				shopContract.connect(secondUser).approveRequest(0)
			).to.be.revertedWithCustomError(shopContract, 'OwnableUnauthorizedAccount');
		});
	});

	describe('DisapproveRequest', function () {
		it('Should disapprove a request', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			await shopContract.connect(owner).approveRequest(0);
			await shopContract.connect(owner).disapproveRequest(0);
			const affiliateReq = await shopContract.affiliateRequests(0);
			expect(affiliateReq.isConfirmed).to.equal(false);
		});

		it('Should not disapprove a request if it is not the producer', async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			await shopContract
				.connect(firstUser)
				.requestAffiliate(await getProductId(nftAddress, 1));
			await shopContract.connect(owner).approveRequest(0);
			await expect(
				shopContract.connect(secondUser).disapproveRequest(0)
			).to.be.revertedWithCustomError(shopContract, 'OwnableUnauthorizedAccount');
		});
	});

	describe('NFT Claim', function () {
		const CART_AMOUNT = 2;
		let manager: ReturnType<typeof ethers.Wallet.createRandom>;
		let cart: { amount: number; productId: string; nullifier: string }[];

		beforeEach(async function () {
			await shopContract.connect(owner).mintAndRegister({
				accepted: true,
				affiliatePercentage: 100,
				amount: 1000,
				nftAddress: await nftContract.getAddress(),
				nftType: NFTType.ERC1155,
				productType: ProductType.DIGITAL,
				royalty: 1200,
				uri: 'ipfs.io/ipfs/randomhash',
			});
			manager = ethers.Wallet.createRandom();
			await shopContract.setManager(manager.address);
			cart = [
				{
					amount: CART_AMOUNT,
					productId: await getProductId(nftAddress, 1),
					nullifier: ethers.hexlify(ethers.randomBytes(32)),
				},
			];
		});

		function signPurchase(buyer: string) {
			const encodedData = ethers.AbiCoder.defaultAbiCoder().encode(
				[
					'tuple(tuple(uint256 amount, uint256 productId, uint256 nullifier)[] cart, address shop, address buyer)',
				],
				[{ cart, shop: shopAddress, buyer }]
			);
			return manager.signMessage(ethers.getBytes(ethers.keccak256(encodedData)));
		}

		it('Should send the claimed NFTs to the buyer named in the signature', async function () {
			const buyer = firstUser.address;
			const signature = await signPurchase(buyer);

			await expect(
				shopContract
					.connect(firstUser)
					.claimPurchase(manager.address, signature, { cart, shop: shopAddress, buyer })
			)
				.to.emit(shopContract, 'ProductClaimed')
				.withArgs(cart[0].productId, buyer, CART_AMOUNT);

			expect(await nftContract.balanceOf(buyer, 1)).to.equal(CART_AMOUNT);
			expect(await nftContract.balanceOf(shopAddress, 1)).to.equal(1000 - CART_AMOUNT);
		});

		it('Should send the NFTs to the buyer when another account submits the claim', async function () {
			const buyer = firstUser.address;
			const signature = await signPurchase(buyer);

			await shopContract
				.connect(secondUser)
				.claimPurchase(manager.address, signature, { cart, shop: shopAddress, buyer });

			expect(await nftContract.balanceOf(buyer, 1)).to.equal(CART_AMOUNT);
			expect(await nftContract.balanceOf(secondUser.address, 1)).to.equal(0);
		});

		it('Should send a claimed ERC721 to the buyer when another account submits the claim', async function () {
			const ERC721Mock = await ethers.getContractFactory('ERC721Mock');
			const erc721 = await ERC721Mock.deploy('Single', 'ONE');
			const tokenId = 7;
			await erc721.mint(owner.address, tokenId);
			await erc721.connect(owner).approve(shopAddress, tokenId);
			await shopContract.connect(owner).registerProduct({
				tokenId,
				nftAddress: await erc721.getAddress(),
				nftType: NFTType.ERC721,
				productType: ProductType.DIGITAL,
				affiliatePercentage: 100,
			});
			cart = [
				{
					amount: 1,
					productId: await getProductId(await erc721.getAddress(), tokenId),
					nullifier: ethers.hexlify(ethers.randomBytes(32)),
				},
			];
			const buyer = firstUser.address;
			const signature = await signPurchase(buyer);

			await shopContract
				.connect(secondUser)
				.claimPurchase(manager.address, signature, { cart, shop: shopAddress, buyer });

			expect(await erc721.ownerOf(tokenId)).to.equal(buyer);
		});

		it('Should reject a claim whose buyer was changed after signing', async function () {
			const signature = await signPurchase(firstUser.address);

			await expect(
				shopContract.connect(secondUser).claimPurchase(manager.address, signature, {
					cart,
					shop: shopAddress,
					buyer: secondUser.address,
				})
			).to.be.revertedWith('Invalid signature');

			expect(await nftContract.balanceOf(secondUser.address, 1)).to.equal(0);
			expect(await nftContract.balanceOf(shopAddress, 1)).to.equal(1000);
		});

		it('Should reject a claim that names no buyer', async function () {
			const buyer = ethers.ZeroAddress;
			const signature = await signPurchase(buyer);

			await expect(
				shopContract.claimPurchase(manager.address, signature, { cart, shop: shopAddress, buyer })
			).to.be.revertedWith('Invalid buyer');
		});

		it('Should hash the signed data to the value signers are tested against', async function () {
			// Signers outside this repository pin the same value. If it changes, change them too.
			const digest = await shopContract.getMessageHash({
				cart: [
					{ amount: 1, productId: 123, nullifier: 456 },
					{ amount: 2, productId: 789, nullifier: 101 },
				],
				shop: '0x0000000000000000000000000000000000000003',
				buyer: '0x000000000000000000000000000000000000000b',
			});

			expect(digest).to.equal(
				'0xf7b3e492933453f4d2979560d28183212f380f1a8ad6480efa5e0ea3a08877e8'
			);
		});

		it('Should not claim an NFT twice', async function () {
			const buyer = firstUser.address;
			const signature = await signPurchase(buyer);
			const purchase = { cart, shop: shopAddress, buyer };

			await shopContract.claimPurchase(manager.address, signature, purchase);
			await expect(
				shopContract.claimPurchase(manager.address, signature, purchase)
			).to.be.revertedWithCustomError(shopContract, 'AlreadyClaimed');

			expect(await nftContract.balanceOf(buyer, 1)).to.equal(CART_AMOUNT);
		});
	});
});
